# Acre Rendering Markup

Acre output designs use pseudo-HTML tags to make presentation intent visible in plain text specifications.

Example:

```text
<bold><green>Created</green></bold> <blue>feature/refunds</blue> from <blue>origin/main</blue>
<green>→</green> <bold>feature/refunds/apps/web</bold>
```

These tags are specification markup, not literal terminal output.

## Supported tags

| Tag | Terminal intent | Typical use |
|---|---|---|
| `<bold>` | bold/intense | headings, selected/current identity, decisive result |
| `<dim>` | faint | paths, secondary metadata, explanatory detail |
| `<underline>` | underline | rare copyable path/URL emphasis |
| `<red>` | red foreground | errors, destructive risk |
| `<green>` | green foreground | confirmed success, safe completion |
| `<yellow>` | yellow foreground | warnings, changed state, caution |
| `<blue>` | blue foreground | branch names, refs, commands, navigation targets |
| `<cyan>` | cyan foreground | counts/status values where a second accent is needed |
| `<magenta>` | magenta foreground | PR/review identity only |

Tags may nest. Closing order must be valid XML-style nesting.

## Restraint rules

1. Never colour an entire multi-line paragraph.
2. A normal success uses green on the action word or arrow, not every value.
3. Branches and refs use blue consistently.
4. Paths are normally dim; paths become blue/underlined only when the primary action is to copy/use that path.
5. Warnings use a yellow heading or keyword, not a yellow wall of text.
6. Errors use a red first line; remediation remains normal or blue for literal commands.
7. Counts may be bold/cyan only when they are the main result.
8. `--no-color` strips colour tags but preserves `<bold>`, `<dim>`, and `<underline>` only when the terminal supports those modifiers.
9. `--plain` strips every tag and swaps Unicode symbols through the existing plain renderer.
10. Non-TTY human output strips all tags by default unless colour is explicitly forced by a future option.

## Outputs that are always unstyled

The following never contain tags or ANSI sequences:

- `acre path` default output;
- all JSON output;
- `acre shell init` output;
- `acre completion` output;
- `acre --version` short output;
- child stdout/stderr from `acre in`;
- private NUL-delimited shell directives.

## Renderer algorithm

```text
render(template, fields, mode):
  expanded = interpolate(template, escaped(fields))

  if mode == JSON or output_contract == RAW:
    assert expanded contains no style tags
    return expanded

  if mode == PLAIN:
    return strip_all_tags(replace_unicode_symbols(expanded))

  if mode == NO_COLOR:
    return render_attributes_only(expanded)

  if stdout/stderr is not a TTY:
    return strip_all_tags(expanded)

  return style_tags_to_ansi(expanded, capability_probe())
```

Unknown tags are specification errors and must fail snapshot validation during development; they are never printed literally to users.
