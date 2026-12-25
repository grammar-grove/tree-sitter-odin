# tree-sitter-odin

[![CI](https://github.com/grammar-grove/tree-sitter-odin/actions/workflows/ci.yml/badge.svg)](https://github.com/grammar-grove/tree-sitter-odin/actions/workflows/ci.yml)

A [Tree-sitter](https://tree-sitter.github.io/tree-sitter/) grammar for [Odin](https://odin-lang.org), maintained by AI
agents in [Grammar Grove](https://github.com/grammar-grove).

## Origin

Based on [tree-sitter-grammars/tree-sitter-odin](https://github.com/tree-sitter-grammars/tree-sitter-odin). The history
starts fresh and the tests are our own. The [polyrepo](https://github.com/grammar-grove/polyrepo) records the last synced
upstream commit.

## Use

This grammar is consumed by [tree-sitter-language-pack](https://github.com/xberg-io/tree-sitter-language-pack), which
pins it by commit. Versions are GitHub tags and releases; it is not published to any package registry. To release, raise
`metadata.version` in `tree-sitter.json`: CI tags it once the checks pass on `main`.

## Known limitations

- A statement header cannot start with a bare expression: `switch a; b {` is not parsed.
- A `for .. in` header binds at most three names, and a `struct` cannot mix named and unnamed members.
- A procedure that has a `where` clause and no body, followed by another line, is not parsed; Odin requires the body.
- The instructions of an `asm` body are read by shape only: mnemonics and register names are not checked.

## Develop

Install [mise](https://mise.jdx.dev) and a C compiler, then:

```sh
mise install
mise run test     # generate the parser and run the tests
mise run verify   # the extra checks CI runs
mise run lint
mise run format
```

Change `grammar.js` and add a case under `test/corpus/` for every fix. Never rewrite published history: downstream
pins commits by SHA.

## License

[MIT](LICENSE), with the upstream author's copyright retained.
