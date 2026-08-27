import type { SupportedShell } from "../core/types.js";

// Emits the shell function that wraps the acre binary. It reads the directive file we leave behind,
// which is the only way a child process can move its parent shell.
export function generateShellIntegration(shell: SupportedShell): string {
  if (shell === "fish") return fishIntegration();
  if (shell === "powershell") return powershellIntegration();
  return posixIntegration(shell);
}

// Completions all shell out to `acre __complete`, so the candidate list lives in one place.
export function generateCompletion(shell: SupportedShell): string {
  if (shell === "fish") {
    return [
      "function __acre_complete",
      "  set -l token (commandline -ct)",
      "  command $ACRE_EXECUTABLE __complete $token 2>/dev/null",
      "end",
      "complete -c acre -f -a '(__acre_complete)'",
    ].join("\n");
  }
  if (shell === "powershell") {
    return [
      "Register-ArgumentCompleter -Native -CommandName acre -ScriptBlock {",
      "  param($wordToComplete)",
      "  & $script:AcreExecutable __complete $wordToComplete 2>$null | ForEach-Object {",
      "    [System.Management.Automation.CompletionResult]::new($_, $_, 'ParameterValue', $_)",
      "  }",
      "}",
    ].join("\n");
  }
  if (shell === "zsh") {
    return [
      "_acre_completion() {",
      "  local -a values",
      "  values=(\"${(@f)$(command \"$_acre_executable\" __complete \"${words[CURRENT]}\" 2>/dev/null)}\")",
      "  _describe 'acre target' values",
      "}",
      "compdef _acre_completion acre",
    ].join("\n");
  }
  return [
    "_acre_completion() {",
    "  local current",
    "  current=\"${COMP_WORDS[COMP_CWORD]}\"",
    "  mapfile -t COMPREPLY < <(command \"$_acre_executable\" __complete \"$current\" 2>/dev/null)",
    "}",
    "complete -F _acre_completion acre",
  ].join("\n");
}

// bash and zsh share everything here. Written as a template literal, so mind the escaping.
function posixIntegration(shell: "bash" | "zsh"): string {
  const completion = generateCompletion(shell);
  return `# Acre shell integration for ${shell}.
# Add with: eval "$(acre shell init ${shell})"

_acre_executable="${"${ACRE_EXECUTABLE:-$(command -v acre)}"}"
if [ -z "${"${ACRE_SHELL_SESSION_ID:-}"}" ] && [ -n "$_acre_executable" ]; then
  export ACRE_SHELL_SESSION_ID="$(command "$_acre_executable" __session-id 2>/dev/null)"
fi

acre() {
  local _acre_file _acre_status _acre_version _acre_action _acre_path _acre_token
  if [ -n "${"${ACRE_EXECUTABLE:-}"}" ] && [ -x "$ACRE_EXECUTABLE" ]; then
    _acre_executable="$ACRE_EXECUTABLE"
  fi
  if [ -z "$_acre_executable" ] || [ ! -x "$_acre_executable" ]; then
    printf '%s\\n' 'Acre executable not found.' >&2
    return 127
  fi
  _acre_file="$(mktemp "${"${TMPDIR:-/tmp}"}/acre-directive.XXXXXX")" || return 3
  chmod 600 "$_acre_file" 2>/dev/null || true
  if ACRE_DIRECTIVE_FILE="$_acre_file" ACRE_SHELL_SESSION_ID="$ACRE_SHELL_SESSION_ID" ACRE_SHELL_PID="$$" command "$_acre_executable" "$@"; then
    _acre_status=0
  else
    _acre_status=$?
  fi

  if { [ "$_acre_status" -eq 0 ] || [ "$_acre_status" -eq 194 ]; } && [ -s "$_acre_file" ]; then
    exec 9<"$_acre_file"
    IFS= read -r -d '' _acre_version <&9 || true
    IFS= read -r -d '' _acre_action <&9 || true
    IFS= read -r -d '' _acre_path <&9 || true
    IFS= read -r -d '' _acre_token <&9 || true
    exec 9<&-

    if [ "$_acre_version" != "acre-directive-v1" ]; then
      printf '%s\\n' 'Acre returned an unsupported shell directive.' >&2
      _acre_status=3
    elif [ "$_acre_action" = "cd" ] && [ "$_acre_status" -eq 0 ]; then
      if [ -d "$_acre_path" ]; then
        builtin cd -- "$_acre_path" || _acre_status=$?
      else
        printf 'Acre navigation target is unavailable: %s\\n' "$_acre_path" >&2
        _acre_status=3
      fi
    elif [ "$_acre_action" = "resume-after-cd" ] && [ "$_acre_status" -eq 194 ]; then
      if [ -d "$_acre_path" ] && [ -n "$_acre_token" ]; then
        builtin cd -- "$_acre_path" || _acre_status=$?
        if [ "$_acre_status" -eq 194 ]; then _acre_status=0; fi
        if [ "$_acre_status" -eq 0 ]; then
          : > "$_acre_file"
          if ACRE_DIRECTIVE_FILE="$_acre_file" ACRE_SHELL_SESSION_ID="$ACRE_SHELL_SESSION_ID" ACRE_SHELL_PID="$$" command "$_acre_executable" __resume "$_acre_token"; then
            _acre_status=0
          else
            _acre_status=$?
          fi
        fi
      else
        printf 'Acre safe destination is unavailable: %s\\n' "$_acre_path" >&2
        _acre_status=3
      fi
    fi
  fi
  rm -f -- "$_acre_file"
  return "$_acre_status"
}

${completion}
`;
}

// fish isn't POSIX, so the whole thing is written out again rather than shimmed.
function fishIntegration(): string {
  return `# Acre shell integration for fish.
# Add with: acre shell init fish | source

set -g __acre_executable (test -n "$ACRE_EXECUTABLE"; and echo $ACRE_EXECUTABLE; or type -P acre)
if test -z "$ACRE_SHELL_SESSION_ID"; and test -n "$__acre_executable"
  set -gx ACRE_SHELL_SESSION_ID (command $__acre_executable __session-id 2>/dev/null)
end

function acre --description 'Warm, reusable Git workspaces'
  if test -n "$ACRE_EXECUTABLE"; and test -x "$ACRE_EXECUTABLE"
    set -g __acre_executable $ACRE_EXECUTABLE
  end
  if test -z "$__acre_executable"; or not test -x "$__acre_executable"
    echo 'Acre executable not found.' >&2
    return 127
  end
  set -l file (mktemp "$TMPDIR/acre-directive.XXXXXX" 2>/dev/null; or mktemp /tmp/acre-directive.XXXXXX)
  or return 3
  chmod 600 $file 2>/dev/null
  env ACRE_DIRECTIVE_FILE=$file ACRE_SHELL_SESSION_ID=$ACRE_SHELL_SESSION_ID ACRE_SHELL_PID=$fish_pid $__acre_executable $argv
  set -l status_code $status
  if test -s $file; and contains -- $status_code 0 194
    set -l fields (string split0 < $file)
    if test (count $fields) -lt 3; or test "$fields[1]" != acre-directive-v1
      echo 'Acre returned an unsupported shell directive.' >&2
      set status_code 3
    else if test "$fields[2]" = cd; and test $status_code -eq 0
      if test -d "$fields[3]"
        builtin cd -- "$fields[3]"
        set status_code $status
      else
        echo "Acre navigation target is unavailable: $fields[3]" >&2
        set status_code 3
      end
    else if test "$fields[2]" = resume-after-cd; and test $status_code -eq 194
      if test (count $fields) -ge 4; and test -d "$fields[3]"
        builtin cd -- "$fields[3]"
        set status_code $status
        if test $status_code -eq 0
          printf '' > $file
          env ACRE_DIRECTIVE_FILE=$file ACRE_SHELL_SESSION_ID=$ACRE_SHELL_SESSION_ID ACRE_SHELL_PID=$fish_pid $__acre_executable __resume "$fields[4]"
          set status_code $status
        end
      else
        echo "Acre safe destination is unavailable: $fields[3]" >&2
        set status_code 3
      end
    end
  end
  rm -f -- $file
  return $status_code
end

${generateCompletion("fish")}
`;
}

// No mktemp, so a guid names the file, and $LASTEXITCODE has to be set by hand on every path.
function powershellIntegration(): string {
  return `# Acre shell integration for PowerShell.
$script:AcreExecutable = if ($env:ACRE_EXECUTABLE) { $env:ACRE_EXECUTABLE } else { (Get-Command acre -CommandType Application -ErrorAction SilentlyContinue).Source }
if ($script:AcreExecutable -and -not $env:ACRE_SHELL_SESSION_ID) {
  $env:ACRE_SHELL_SESSION_ID = (& $script:AcreExecutable __session-id 2>$null).Trim()
}

function global:acre {
  param([Parameter(ValueFromRemainingArguments = $true)][string[]]$AcreArgs)
  if (-not $script:AcreExecutable) { [Console]::Error.WriteLine('Acre executable not found.'); $global:LASTEXITCODE = 127; return }
  $file = Join-Path ([IO.Path]::GetTempPath()) ('acre-directive-' + [guid]::NewGuid().ToString('N'))
  [IO.File]::WriteAllBytes($file, [byte[]]@())
  $env:ACRE_DIRECTIVE_FILE = $file
  $env:ACRE_SHELL_PID = [string]$PID
  & $script:AcreExecutable @AcreArgs
  $code = $LASTEXITCODE
  if ((Test-Path $file) -and (Get-Item $file).Length -gt 0 -and ($code -eq 0 -or $code -eq 194)) {
    $fields = ([Text.Encoding]::UTF8.GetString([IO.File]::ReadAllBytes($file))).Split([char]0, [StringSplitOptions]::RemoveEmptyEntries)
    if ($fields.Count -lt 3 -or $fields[0] -ne 'acre-directive-v1') { [Console]::Error.WriteLine('Acre returned an unsupported shell directive.'); $code = 3 }
    elseif ($fields[1] -eq 'cd' -and $code -eq 0) { Set-Location -LiteralPath $fields[2] }
    elseif ($fields[1] -eq 'resume-after-cd' -and $code -eq 194) {
      Set-Location -LiteralPath $fields[2]
      [IO.File]::WriteAllBytes($file, [byte[]]@())
      & $script:AcreExecutable __resume $fields[3]
      $code = $LASTEXITCODE
    }
  }
  Remove-Item -LiteralPath $file -Force -ErrorAction SilentlyContinue
  $global:LASTEXITCODE = $code
}

${generateCompletion("powershell")}
`;
}
