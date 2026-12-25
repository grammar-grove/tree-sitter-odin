/**
 * @file Odin grammar for tree-sitter
 * @author Amaan Qureshi <amaanq12@gmail.com>
 * @license MIT
 * @see {@link https://odin-lang.org|Official website}
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

// Binary levels follow the compiler's token precedence, except around `in`: it binds tighter than a
// comparison, as in the compiler, but looser than a range, so that `for i in 0..<n` keeps the
// range together.
const PREC = {
  TERNARY: 1,
  LOGICAL_OR: 2,
  LOGICAL_AND: 3,
  COMPARE: 4,
  IN: 5,
  RANGE: 6,
  ADD: 7,
  MULTIPLY: 8,
  UNARY: 9,
  POSTFIX: 10,
};

const UPDATE_OPERATORS = [
  "+=",
  "-=",
  "*=",
  "/=",
  "%=",
  "%%=",
  "&=",
  "|=",
  "~=",
  "^=",
  "<<=",
  ">>=",
  "||=",
  "&&=",
  "&~=",
];

module.exports = grammar({
  name: "odin",

  externals: ($) => [
    $._newline,
    $.block_comment,
    $._error_sentinel,
    // `1.`, which a regular expression cannot tell from the start of `1..<2`.
    $._trailing_point_float,
    // The line break before a procedure body that starts on its own line.
    $._body_newline,
  ],

  extras: ($) => [$.comment, $.block_comment, /\s/, /\\\r?\n/],

  supertypes: ($) => [$.declaration, $.expression, $.literal, $.statement],

  word: ($) => $.identifier,

  conflicts: ($) => [
    [$.switch_statement, $.struct],
    [$._for_in_expression, $.in_expression],
    [$._type_switch, $.in_expression],
    [$._value, $.polymorphic_type],
    [$._statement_directive, $.call_expression],
    [$._expression_no_tag, $.field_type],
    [$._statement_directive, $.expression],
    [$.matrix_type],
    [$.field, $.struct_member],
    [$._expression_no_tag, $.type, $.named_type],
    [$.bit_field_declaration, $.bit_field_type],
    [$.array_type, $._literal_type],
    [$.bit_set_type, $.bit_set],
    [$.union_declaration, $.union_type],
    [$.enum_declaration, $.enum_type],
    [$.struct_declaration, $.struct_type],
    [$._type_value, $.type],
    [$._expression_no_tag, $.type],
    [$._expression_no_tag, $.polymorphic_type, $._literal_type],
    [$._value, $.update_statement],
    [
      $.procedure_declaration,
      $.overloaded_procedure_declaration,
      $.struct_declaration,
      $.enum_declaration,
      $.union_declaration,
      $.bit_field_declaration,
      $.const_declaration,
      $._value,
    ],
    [$._value, $.assignment_statement],
    [$.const_declaration, $._value, $.assignment_statement, $.update_statement, $.var_declaration],
    [$.array_type],
    [$.procedure_declaration, $._value],
    [$.type, $.named_type],
    [$._type_value, $._literal_type],
    [$.type, $.field_type],
    [$.type, $.polymorphic_type],
    [$._value, $._procedure_type],
    [$._expression_no_tag, $._literal_type],
    [$.procedure, $._procedure_signature],
    [$.const_declaration, $.assignment_statement, $.update_statement, $._for_in_expression, $.var_declaration],
    [$.assignment_statement, $.update_statement, $._for_in_expression],
    [$.member_expression, $._parameterized_struct],
    [$._named_member, $.matrix_type, $._unnamed_member],
    [$._named_member, $.type],
    [$._named_member, $.matrix_type],
    [$._param_header, $.default_parameter, $.pointer_type],
    [$._named_member, $.pointer_type, $._unnamed_member],
    [$.pointer_type],
    [$._named_member, $.pointer_type],
  ],

  rules: {
    source_file: ($) => sep($.declaration, $._separator),

    block: ($) => prec(2, seq("{", sep(seq(optional($._statement_directive), $.statement), $._separator), "}")),

    // `#partial switch`, `#unroll(4) for`.
    _statement_directive: ($) =>
      // One may precede another, as `#no_bounds_check #unroll(4) for`.
      seq(
        optional($.tag),
        $.tag,
        optional(seq("(", commaSepTrailing(seq($._value, optional(seq("=", $._value)))), ")")),
      ),

    tagged_block: ($) => seq($.tag, $.block),

    declaration: ($) =>
      choice(
        $.build_tag,
        $.package_declaration,
        $.import_declaration,
        $.procedure_declaration,
        $.overloaded_procedure_declaration,
        $.struct_declaration,
        $.enum_declaration,
        $.union_declaration,
        $.bit_field_declaration,
        $.variable_declaration,
        $.var_declaration,
        $.const_declaration,
        $.const_type_declaration,
        $.foreign_block,
        $.when_statement,
        $._expression_no_tag,
      ),

    build_tag: (_) => seq("#+", /.+/),

    package_declaration: ($) => seq("package", $.identifier),

    // Only `foreign import` takes a list, whose entries may be conditional.
    import_declaration: ($) =>
      seq(
        optional($.attributes),
        choice(
          seq("import", optional(field("alias", $.identifier)), $.string),
          seq(
            "foreign",
            "import",
            optional(field("alias", $.identifier)),
            choice($.string, seq("{", commaSepTrailing($.expression), "}")),
          ),
        ),
      ),

    procedure_declaration: ($) =>
      seq(optional($.attributes), $.expression, "::", optional($.tag), choice($.procedure, $.asm_procedure)),

    // `asm(a: u64) -> (r: u64) [a -> r, #clobber %flags] { .. }`.
    asm_procedure: ($) =>
      seq("asm", $.parameters, optional(seq("->", $.type)), optional($.asm_specifications), $.asm_body),

    asm_specifications: ($) => seq("[", commaSepTrailing(choice($.asm_specification, $.asm_clobber)), "]"),

    asm_specification: ($) =>
      seq(
        $.identifier,
        optional(seq("->", $.identifier)),
        optional(seq(":", $.type)),
        optional(seq("=", choice($.identifier, $.asm_register))),
        optional($.tag),
      ),

    // `#clobber %rax`, `#clobber memory`, `#volatile`.
    asm_clobber: ($) => seq($.tag, optional(choice($.asm_register, $.identifier))),

    asm_body: ($) =>
      seq(
        "{",
        repeat(choice($.asm_label, $._separator, seq($._asm_statement, $._separator))),
        optional($._asm_statement),
        "}",
      ),

    _asm_statement: ($) => choice($.asm_instruction, $.asm_directive),

    asm_label: ($) => seq(".", $.identifier, ":"),

    asm_instruction: ($) => seq(field("mnemonic", $.identifier), commaSep($._asm_operand)),

    // `#byte 1, 2`, `#align 16`.
    asm_directive: ($) => seq($.tag, commaSep($._asm_operand)),

    _asm_operand: ($) =>
      choice(
        $._asm_term,
        $.asm_memory,
        $.asm_register_group,
        // `#pre [..]`, `#post [..]`.
        seq($.tag, $.asm_memory),
      ),

    _asm_term: ($) =>
      choice(
        $.asm_register,
        $.identifier,
        $.number,
        $.float,
        $.character,
        $.parenthesized_expression,
        alias($._asm_member, $.member_expression),
        alias($._asm_label_reference, $.asm_label),
        alias($._asm_unary, $.unary_expression),
        alias($._asm_index, $.index_expression),
        alias($._asm_scaled, $.binary_expression),
      ),

    _asm_member: ($) => seq($.identifier, ".", $.identifier),

    _asm_label_reference: ($) => seq(".", $.identifier),

    _asm_unary: ($) => prec(3, seq(field("operator", choice("+", "-", "~")), field("argument", $._asm_term))),

    _asm_index: ($) => prec(2, seq($._asm_term, "[", $._asm_term, "]")),

    _asm_scaled: ($) =>
      prec.left(
        1,
        seq(field("left", $._asm_term), field("operator", choice("*", "<<", ">>")), field("right", $._asm_term)),
      ),

    asm_register: ($) => seq("%", $.identifier, optional(seq(".", $.identifier))),

    // `[base + index*4 - 8]:u32`, `[%fs: offset]`.
    asm_memory: ($) =>
      prec.right(
        seq(
          "[",
          optional(seq($.asm_register, ":")),
          $._asm_term,
          repeat(seq(choice("+", "-"), $._asm_term)),
          "]",
          optional(seq(":", $.type)),
        ),
      ),

    asm_register_group: ($) =>
      prec.right(
        seq(
          "{",
          $._asm_term,
          choice(
            seq(choice("..=", "..<"), $._asm_term, optional(",")),
            seq(repeat(seq(",", $._asm_term)), optional(",")),
          ),
          "}",
          optional(seq(":", $.type)),
        ),
      ),

    procedure: ($) =>
      prec.right(
        seq(
          "proc",
          optional($.calling_convention),
          $.parameters,
          optional(seq("->", optional($.tag), $.type)),
          repeat($.tag),
          optional(seq($.where_clause, repeat($.tag))),
          optional(seq(optional($._body_newline), field("body", choice($.block, $.uninitialized)))),
        ),
      ),

    where_clause: ($) => prec.right(seq("where", commaSep1($.expression))),

    calling_convention: (_) => token(seq('"', /[A-Za-z0-9_\/-]*/, '"')),

    overloaded_procedure_declaration: ($) =>
      seq(
        optional($.attributes),
        $.expression,
        "::",
        choice("proc", "asm"),
        "{",
        commaSepTrailing(seq($.expression, optional(alias($._member_constraint, $.where_clause)))),
        "}",
      ),

    // Within a procedure group the comma separates members, so one condition only.
    _member_constraint: ($) => seq("where", $.expression),

    struct_declaration: ($) =>
      prec.dynamic(
        1,
        seq(
          optional($.attributes),
          $.expression,
          "::",
          "struct",
          optional($.polymorphic_parameters),
          repeat($._type_directive),
          optional($.where_clause),
          "{",
          optional(choice(commaSepTrailing1($.field), commaSepTrailing1(alias($._unnamed_member, $.field)))),
          "}",
        ),
      ),

    // `#align(16)`, `#align 16`, `#no_nil` and the like.
    _type_directive: ($) => seq($.tag, optional(choice($.identifier, $.number, $.parenthesized_expression))),

    enum_declaration: ($) =>
      prec.dynamic(
        1,
        seq(
          optional($.attributes),
          optional("using"),
          $.expression,
          "::",
          "enum",
          optional($.type),
          "{",
          commaSepTrailing($._enum_member),
          "}",
        ),
      ),

    _enum_member: ($) => seq(optional($.tag), $.identifier, optional(seq("=", $.expression))),

    union_declaration: ($) =>
      prec.dynamic(
        1,
        seq(
          optional($.attributes),
          $.expression,
          "::",
          "union",
          optional($.polymorphic_parameters),
          repeat($._type_directive),
          optional($.where_clause),
          "{",
          commaSepTrailing($.type),
          "}",
        ),
      ),

    bit_field_declaration: ($) =>
      prec.dynamic(
        1,
        seq(
          optional($.attributes),
          $.expression,
          "::",
          "bit_field",
          $.type,
          "{",
          commaSepTrailing($._bit_field_member),
          "}",
        ),
      ),

    _bit_field_member: ($) => seq($.identifier, ":", $.type, "|", $.expression, optional($.string)),

    variable_declaration: ($) =>
      prec.right(seq(optional($.attributes), commaSep1($.expression), ":=", commaSep1($._value), optional(","))),

    const_declaration: ($) =>
      prec.right(seq(optional($.attributes), commaSep1($.expression), "::", commaSep1($._value))),

    const_type_declaration: ($) => prec.right(1, seq(optional($.attributes), $.expression, ":", $.type, ":", $._value)),

    // Anything that may stand on the right of a declaration or as a call argument.
    _value: ($) => choice($.expression, $.procedure, $.asm_procedure, $._type_value),

    // Types that are not also expressions.
    _type_value: ($) =>
      choice(
        $.array_type,
        $.pointer_type,
        $.bit_set_type,
        $.struct_type,
        $.union_type,
        $.enum_type,
        $.bit_field_type,
        $.constant_type,
      ),

    foreign_block: ($) => seq(optional($.attributes), "foreign", optional($.identifier), $.block),

    attributes: ($) => repeat1($.attribute),

    attribute: ($) =>
      seq(
        "@",
        choice($.identifier, seq("(", commaSepTrailing1(seq($.identifier, optional(seq("=", $.expression)))), ")")),
      ),

    parameters: ($) => seq("(", commaSepTrailing(choice($.parameter, $.default_parameter)), ")"),

    parameter: ($) => prec.right(seq(commaSep1($._param_header), optional($._param_type))),

    _param_header: ($) =>
      seq(
        repeat($.tag),
        optional($._using),
        optional("$"),
        choice(
          $.identifier,
          $.variadic_type,
          $.array_type,
          $.pointer_type,
          $.field_type,
          $._procedure_type,
          $.map_type,
          $.polymorphic_type,
        ),
      ),

    _using: ($) => prec.right(seq("using", repeat($.tag))),

    _param_type: ($) => prec.right(seq(":", optional($.tag), $.type, optional(seq("=", $._value)), optional($.string))),

    default_parameter: ($) => seq(repeat($.tag), optional($._using), optional("$"), $.identifier, ":=", $._value),

    polymorphic_parameters: ($) =>
      seq(
        "(",
        commaSepTrailing1(
          seq(
            commaSep1(seq(optional("$"), $.identifier)),
            choice(seq(":", $.type, optional(seq("=", $._value))), seq(":=", $._value)),
          ),
        ),
        ")",
      ),

    field: ($) => prec.right(seq($._named_member, optional($.string))),

    _named_member: ($) =>
      seq(commaSep1(seq(repeat($.tag), optional($._using), $.identifier)), ":", repeat($.tag), $.type),

    statement: ($) =>
      prec(
        1,
        choice(
          $.procedure_declaration,
          $.overloaded_procedure_declaration,
          $.struct_declaration,
          $.enum_declaration,
          $.union_declaration,
          $.bit_field_declaration,
          $.const_declaration,
          $.const_type_declaration,
          $.import_declaration,
          $.assignment_statement,
          $.update_statement,
          $.if_statement,
          $.when_statement,
          $.for_statement,
          $.switch_statement,
          $.defer_statement,
          $.break_statement,
          $.continue_statement,
          $.fallthrough_statement,
          $.label_statement,
          $.using_statement,
          $.return_statement,
          $._expression_no_tag,
          $.var_declaration,
          $.foreign_block,
          $.tagged_block,
          $.block,
        ),
      ),

    assignment_statement: ($) =>
      prec.right(
        seq(
          optional(seq($.attributes, optional($.tag))),
          optional("using"),
          commaSep1($.expression),
          choice("=", ":="),
          commaSep1($._value),
        ),
      ),

    update_statement: ($) => seq(commaSep1($.expression), choice(...UPDATE_OPERATORS), commaSep1($.expression)),

    if_statement: ($) =>
      prec.right(
        seq(
          "if",
          optional($._header_initializer),
          field("condition", $.expression),
          $._body,
          repeat($.else_if_clause),
          optional($.else_clause),
        ),
      ),

    else_if_clause: ($) =>
      prec.right(seq($._else, "if", optional($._header_initializer), field("condition", $.expression), $._body)),

    else_clause: ($) => prec.right(seq($._else, $._body)),

    // A `do` body may carry its own `;` before an `else`.
    _body: ($) =>
      prec.right(choice(field("consequence", $.block), seq("do", optional($.tag), field("consequence", $.statement)))),

    // A `;` may close a `do` body before `else`. One token, so that any other `;` stays a separator.
    _else: (_) => choice("else", alias(token(prec(1, /;[ \t]*else/)), "else")),

    when_statement: ($) =>
      prec.right(seq("when", $.expression, $._when_body, repeat($.else_when_clause), optional($.else_clause))),

    else_when_clause: ($) => prec.right(seq($._else, "when", $.expression, $._when_body)),

    _when_body: ($) => prec.right(choice($.block, seq("do", optional($.tag), $.statement))),

    _simple_statement: ($) =>
      choice($.assignment_statement, $.update_statement, $.var_declaration, $.const_declaration),

    // `a(); b` in the header of an `if` or `switch`.
    _header_initializer: ($) =>
      seq(optional(field("initializer", choice($._simple_statement, prec.dynamic(-1, $.expression)))), ";"),

    for_statement: ($) =>
      prec.right(
        seq(
          "for",
          optional(
            choice(
              seq(
                optional(seq(optional(field("initializer", $._simple_statement)), ";")),
                optional(field("condition", $.expression)),
                optional(seq(";", optional(field("post", choice($.update_statement, $.assignment_statement))))),
              ),
              $._for_in_expression,
            ),
          ),
          field("consequence", choice($.block, seq("do", $.statement))),
        ),
      ),

    // Ties with `in_expression` so that both are tried, and the loop header wins.
    _for_in_expression: ($) => {
      const initializer = optional(seq(optional(field("initializer", $._simple_statement)), ";"));
      return prec.dynamic(
        2,
        choice(
          prec(PREC.IN, seq(initializer, optional($.expression), "in", $.expression)),
          // Two names, or three for the lanes of `#unroll`. No precedence here, so that
          // `a, b, c := ..` can still be an initializer.
          seq(initializer, $.expression, ",", $.expression, "in", $.expression),
          seq(initializer, $.expression, ",", $.expression, ",", $.expression, "in", $.expression),
        ),
      );
    },

    switch_statement: ($) =>
      seq(
        "switch",
        optional(
          seq(
            optional($._header_initializer),
            optional(
              choice(
                prec.dynamic(1, seq(optional("in"), field("condition", $.expression))),
                prec.dynamic(2, $._type_switch),
              ),
            ),
          ),
        ),
        "{",
        repeat($.switch_case),
        "}",
      ),

    // `v in x`: the value is bound, unlike in `in_expression`.
    _type_switch: ($) => prec(PREC.IN, seq($.expression, "in", field("condition", $.expression))),

    switch_case: ($) =>
      prec.right(
        seq(
          "case",
          commaSep(field("condition", choice($.expression, $._type_value, $.procedure))),
          ":",
          sep(seq(optional($.tag), $.statement), $._separator),
        ),
      ),

    defer_statement: ($) => prec.right(seq("defer", optional($.tag), $.statement)),

    break_statement: ($) => prec.right(seq("break", optional($.identifier))),

    continue_statement: ($) => prec.right(seq("continue", optional($.identifier))),

    fallthrough_statement: (_) => "fallthrough",

    var_declaration: ($) =>
      prec.right(
        seq(
          optional($.attributes),
          optional("using"),
          commaSep1($.expression),
          ":",
          optional($.tag),
          choice(
            seq($.type, optional(seq(choice("=", ":"), commaSep1($._value)))),
            // The type is omitted, as in `x: = 1`.
            seq("=", commaSep1($._value)),
          ),
        ),
      ),

    return_statement: ($) => prec.right(1, seq("return", optional(commaSepTrailing1($._value)))),

    label_statement: ($) =>
      seq(
        $.expression,
        ":",
        optional($._statement_directive),
        choice($.if_statement, $.for_statement, $.switch_statement, $.block),
      ),

    using_statement: ($) => seq("using", $.expression),

    expression: ($) => prec.left(choice($._expression_no_tag, $.tag)),

    _expression_no_tag: ($) =>
      choice(
        $.unary_expression,
        $.binary_expression,
        $.ternary_expression,
        $.call_expression,
        $.selector_call_expression,
        $.member_expression,
        $.index_expression,
        $.slice_expression,
        $.range_expression,
        $.cast_expression,
        $.parenthesized_expression,
        $.in_expression,
        $.variadic_expression,
        $.or_return_expression,
        $.or_continue_expression,
        $.or_break_expression,
        $.identifier,
        $.address,
        $.map_type,
        $.distinct_type,
        $.matrix_type,
        $.literal,
        $.tagged_expression,
        "?",
      ),

    // A directive in front of a value: `#force_inline f()`, `#type proc()`.
    tagged_expression: ($) => prec.right(PREC.UNARY, seq($.tag, $._value)),

    unary_expression: ($) =>
      prec.right(
        PREC.UNARY,
        seq(field("operator", choice("+", "-", "~", "!", "&", "**")), field("argument", $.expression)),
      ),

    binary_expression: ($) => {
      const table = [
        ["||", PREC.LOGICAL_OR],
        ["&&", PREC.LOGICAL_AND],
        [">", PREC.COMPARE],
        [">=", PREC.COMPARE],
        ["<=", PREC.COMPARE],
        ["<", PREC.COMPARE],
        ["==", PREC.COMPARE],
        ["!=", PREC.COMPARE],
        ["|", PREC.ADD],
        ["~", PREC.ADD],
        ["+", PREC.ADD],
        ["-", PREC.ADD],
        ["&", PREC.MULTIPLY],
        ["&~", PREC.MULTIPLY],
        ["<<", PREC.MULTIPLY],
        [">>", PREC.MULTIPLY],
        ["*", PREC.MULTIPLY],
        ["/", PREC.MULTIPLY],
        ["%", PREC.MULTIPLY],
        ["%%", PREC.MULTIPLY],
        ["or_else", PREC.TERNARY],
      ];

      return choice(
        ...table.map(([operator, precedence]) => {
          return prec.left(
            precedence,
            seq(
              field("left", $.expression),
              // @ts-ignore
              field("operator", operator),
              field(
                "right",
                precedence === PREC.COMPARE
                  ? choice($.expression, $.pointer_type, $.array_type, $.procedure)
                  : $.expression,
              ),
            ),
          );
        }),
      );
    },

    ternary_expression: ($) =>
      prec.right(
        PREC.TERNARY,
        seq(
          field("condition", choice($.expression, $.array_type)),
          choice(
            seq("?", field("consequence", $._value), ":", field("alternative", $._value)),
            seq(choice("if", "when"), field("consequence", $._value), "else", field("alternative", $._value)),
          ),
        ),
      ),

    call_expression: ($) =>
      prec.left(
        PREC.POSTFIX,
        seq(
          field("function", choice($._expression_no_tag, $.tag, $.procedure, $.asm_procedure)),
          "(",
          commaSepTrailing(seq(field("argument", $._value), optional(seq("=", $._value)))),
          ")",
        ),
      ),

    selector_call_expression: ($) =>
      prec.left(PREC.POSTFIX, seq(field("function", $.expression), "->", $.call_expression)),

    member_expression: ($) =>
      choice(
        prec(
          PREC.POSTFIX,
          seq(
            $.expression,
            ".",
            // A literal of a qualified type, `pkg.T{}`, is the selected part.
            choice($.identifier, alias($._qualified_struct, $.struct), $.parenthesized_expression, "?"),
          ),
        ),
        // `pkg.Name(T){..}`: a call until the `{` shows it is a literal.
        prec(PREC.POSTFIX, seq($.expression, ".", alias($._parameterized_struct, $.struct))),
        // An implicit selector, `.Value`.
        prec(PREC.UNARY, seq(".", $.identifier)),
      ),

    _qualified_struct: ($) => prec.dynamic(-1, seq($.identifier, "{", commaSepTrailing($.struct_field), "}")),

    _parameterized_struct: ($) =>
      prec(
        PREC.POSTFIX,
        prec.dynamic(-1, seq($.identifier, "(", commaSep($._value), ")", "{", commaSepTrailing($.struct_field), "}")),
      ),

    index_expression: ($) =>
      prec.left(PREC.POSTFIX, seq($.expression, "[", $.expression, optional(seq(",", $.expression)), "]")),

    slice_expression: ($) =>
      prec.left(
        PREC.POSTFIX,
        seq($.expression, "[", optional(field("start", $.expression)), ":", optional(field("end", $.expression)), "]"),
      ),

    range_expression: ($) => prec.left(PREC.RANGE, seq($.expression, choice("..=", "..<"), $.expression)),

    cast_expression: ($) =>
      prec.right(
        PREC.UNARY,
        choice(
          seq("(", choice($.pointer_type, $.array_type, $._procedure_type), ")", optional($.expression)),
          seq(choice("cast", "transmute"), "(", $.type, ")", $.expression),
          seq("auto_cast", $.expression),
        ),
      ),

    in_expression: ($) => prec.left(PREC.IN, seq($.expression, choice("in", "not_in"), $.expression)),

    variadic_expression: ($) => prec.right(seq("..", $.expression)),

    parenthesized_expression: ($) => seq("(", $._value, ")"),

    or_return_expression: ($) => prec(PREC.POSTFIX, seq($.expression, "or_return")),

    or_continue_expression: ($) =>
      prec.right(PREC.POSTFIX, seq($.expression, "or_continue", optional(field("label", $.identifier)))),

    or_break_expression: ($) => prec.right(PREC.POSTFIX, seq($.expression, "or_break", optional($.identifier))),

    address: ($) => prec(PREC.POSTFIX, seq($.expression, "^")),

    type: ($) =>
      choice(
        $.identifier,
        $.pointer_type,
        $.variadic_type,
        $.array_type,
        $.map_type,
        $.union_type,
        $.bit_set_type,
        $.matrix_type,
        $.field_type,
        $.tuple_type,
        $.struct_type,
        $.enum_type,
        $.bit_field_type,
        $.constant_type,
        $.specialized_type,
        $._procedure_type,
        $.distinct_type,
        $.empty_type,
        $.polymorphic_type,
        $.conditional_type,
        "...",
      ),

    pointer_type: ($) => prec.right(seq(optional($.tag), "^", $.type)),

    variadic_type: ($) => prec.right(seq("..", $.type)),

    array_type: ($) => prec.right(1, seq(optional($.tag), "[", optional($._array_size), "]", optional($.type))),

    _array_size: ($) =>
      choice(
        "^",
        seq("dynamic", optional(seq(";", choice($.constant_type, $.expression)))),
        seq(optional("$"), $.expression),
      ),

    map_type: ($) => prec.right(seq("map", "[", $.type, "]", $.type)),

    union_type: ($) =>
      seq("union", optional($.polymorphic_parameters), repeat($._type_directive), "{", commaSepTrailing($.type), "}"),

    bit_set_type: ($) => seq("bit_set", "[", choice($.constant_type, $.expression), optional(seq(";", $.type)), "]"),

    matrix_type: ($) =>
      prec.right(
        seq(
          optional($.tag),
          "matrix",
          "[",
          choice($.constant_type, $.expression),
          ",",
          choice($.constant_type, $.expression),
          "]",
          $.type,
        ),
      ),

    field_type: ($) => prec.right(seq($.identifier, repeat1(seq(".", $.identifier)))),

    tuple_type: ($) =>
      seq("(", commaSepTrailing(seq(optional($.tag), choice($.type, $.named_type, $.default_type))), ")"),

    struct_type: ($) =>
      seq(
        "struct",
        optional($.polymorphic_parameters),
        repeat($._type_directive),
        optional($.where_clause),
        "{",
        optional(
          choice(commaSepTrailing1($.struct_member), commaSepTrailing1(alias($._unnamed_member, $.struct_member))),
        ),
        "}",
      ),

    struct_member: ($) => prec.right(seq($._named_member, optional($.string))),

    // Members are all named or all bare types, as in `struct{int, f32}`; never a mix, which would
    // make each name of `a, b: int` a candidate type.
    _unnamed_member: ($) => prec.right(seq(repeat($.tag), $.type, optional($.string))),

    enum_type: ($) =>
      seq("enum", optional(field("underlying_type", $.type)), "{", commaSepTrailing($._enum_member), "}"),

    bit_field_type: ($) => seq("bit_field", $.type, "{", commaSepTrailing($._bit_field_member), "}"),

    named_type: ($) =>
      seq(commaSep1(seq(optional("$"), $.identifier)), ":", optional($.tag), $.type, optional($._default_value)),

    _default_value: ($) => prec(1, seq("=", $._value)),

    default_type: ($) => seq($.identifier, ":=", $._value),

    constant_type: ($) => prec.right(seq("$", $.type)),

    specialized_type: ($) => prec.right(seq($.type, "/", $.type)),

    _procedure_type: ($) => alias($.procedure, $.procedure_type),

    distinct_type: ($) => prec.right(seq("distinct", optional($.tag), $.type)),

    empty_type: (_) => "!",

    polymorphic_type: ($) =>
      prec.right(
        seq(choice($.identifier, $.field_type), "(", commaSepTrailing1(choice($.type, $.expression, "..")), ")"),
      ),

    conditional_type: ($) => seq("(", $._conditional, ")"),

    // Chained: `A when x else B when y else C`.
    _conditional: ($) =>
      seq($.type, "when", $.expression, "else", choice($.type, alias($._conditional, $.conditional_type))),

    literal: ($) =>
      prec.right(
        choice(
          $.struct,
          $.map,
          $.bit_set,
          $.matrix,
          $.float,
          $.number,
          $.string,
          $.character,
          $.boolean,
          $.nil,
          $.uninitialized,
        ),
      ),

    // A compound literal of any type but map, bit_set and matrix. Where a `{` could also
    // open a block, as after an `if` condition, the block wins.
    struct: ($) => prec.dynamic(-1, seq(optional($._literal_type), "{", commaSepTrailing($.struct_field), "}")),

    _literal_type: ($) =>
      choice(
        seq("[", optional($._array_size), "]", choice($.type, alias($._signature_element, $.type))),
        seq($.identifier, optional(seq("(", commaSep($._value), ")"))),
        $.struct_type,
        $.union_type,
      ),

    // In `[2]proc() -> int{..}` the braces are the literal's, never a procedure body.
    _signature_element: ($) => alias($._procedure_signature, $.procedure_type),

    _procedure_signature: ($) =>
      prec.dynamic(
        2,
        seq(
          "proc",
          optional($.calling_convention),
          $.parameters,
          optional(seq("->", optional($.tag), $.type)),
          repeat($.tag),
        ),
      ),

    map: ($) =>
      prec.dynamic(
        -1,
        seq("map", "[", $.type, "]", $.type, "{", commaSepTrailing(seq($.expression, "=", $._value)), "}"),
      ),

    bit_set: ($) =>
      prec.dynamic(
        -1,
        seq(
          "bit_set",
          "[",
          $.expression,
          optional(seq(";", field("underlying_type", $.type))),
          "]",
          "{",
          commaSepTrailing($.expression),
          "}",
        ),
      ),

    matrix: ($) =>
      prec.dynamic(
        -1,
        seq(
          "matrix",
          "[",
          $.expression,
          ",",
          $.expression,
          "]",
          $.type,
          "{",
          commaSepTrailing(seq($.expression, optional(seq("=", $.expression)))),
          "}",
        ),
      ),

    struct_field: ($) => prec.right(seq($._value, optional(seq("=", $._value)))),

    number: (_) =>
      token(
        choice(
          /[0-9][0-9_]*([eE]\+?[0-9]+)?[ijk]?/,
          /0[xXh][0-9a-fA-F_]+[ijk]?/,
          /0[oO][0-7_]+[ijk]?/,
          /0[bB][01_]+[ijk]?/,
          /0[dz][0-9a-bA-B_]+[ijk]?/,
        ),
      ),

    // A digit must follow the point, so that `1..<2` stays a range.
    float: ($) => choice($._float, $._trailing_point_float),

    _float: (_) =>
      token(
        choice(
          /[0-9][0-9_]*\.[0-9][0-9_]*([eE][+-]?[0-9]+)?[ijk]?/,
          /[0-9][0-9_]*[eE]-[0-9]+[ijk]?/,
          /\.[0-9][0-9_]*([eE][+-]?[0-9]+)?[ijk]?/,
        ),
      ),

    string: ($) =>
      choice(
        seq('"', repeat(choice($.string_content, $.escape_sequence)), token.immediate('"')),
        seq("`", optional(alias($._raw_string_content, $.string_content)), token.immediate("`")),
        seq(
          '"""',
          repeat(choice(alias($._multiline_content, $.string_content), $.escape_sequence)),
          token.immediate('"""'),
        ),
        seq("```", repeat(alias($._multiline_raw_content, $.string_content)), token.immediate("```")),
      ),

    string_content: (_) => token.immediate(prec(1, /[^"\\\n]+/)),

    _raw_string_content: (_) => token.immediate(prec(1, /[^`]+/)),

    _multiline_content: (_) => token.immediate(prec(1, /([^"\\]|"[^"\\]|""[^"\\])+/)),

    _multiline_raw_content: (_) => token.immediate(prec(1, /([^`]|`[^`]|``[^`])+/)),

    character: ($) => seq("'", choice(token.immediate(prec(1, /[^'\\\n]/)), $.escape_sequence), token.immediate("'")),

    escape_sequence: (_) =>
      token.immediate(
        seq(
          "\\",
          choice(
            /[^xuU0-7\n]/,
            /[0-7]{1,3}/,
            /x[0-9a-fA-F]{2}/,
            /u[0-9a-fA-F]{4}/,
            /u\{[0-9a-fA-F]+\}/,
            /U[0-9a-fA-F]{8}/,
          ),
        ),
      ),

    boolean: (_) => choice("true", "false"),

    nil: (_) => "nil",

    uninitialized: (_) => "---",

    tag: (_) => token(/#[a-zA-Z_][a-zA-Z0-9_]*/),

    identifier: (_) => /[_\p{XID_Start}][_\p{XID_Continue}]*/u,

    _separator: ($) => choice($._newline, ";"),

    comment: (_) => token(seq(choice("//", "#!"), /[^\r\n]*/)),
  },
});

module.exports.PREC = PREC;

/**
 * Zero or more rules separated by commas.
 *
 * @param {RuleOrLiteral} rule
 *
 * @returns {ChoiceRule}
 */
function commaSep(rule) {
  return optional(commaSep1(rule));
}

/**
 * One or more rules separated by commas.
 *
 * @param {RuleOrLiteral} rule
 *
 * @returns {SeqRule}
 */
function commaSep1(rule) {
  return seq(rule, repeat(seq(",", rule)));
}

/**
 * One or more rules separated by commas, with an optional trailing comma.
 *
 * @param {RuleOrLiteral} rule
 *
 * @returns {SeqRule}
 */
function commaSepTrailing1(rule) {
  return seq(commaSep1(rule), optional(","));
}

/**
 * Zero or more rules separated by commas, with an optional trailing comma.
 *
 * @param {RuleOrLiteral} rule
 *
 * @returns {ChoiceRule}
 */
function commaSepTrailing(rule) {
  return optional(commaSepTrailing1(rule));
}

/**
 * Items with any number of separators around them.
 *
 * @param {RuleOrLiteral} rule
 *
 * @param {RuleOrLiteral} separator
 *
 * @returns {ChoiceRule}
 */
function sep(rule, separator) {
  return seq(optional(rule), repeat(seq(separator, optional(rule))));
}
