#include "tree_sitter/parser.h"

#include <stdbool.h>
#include <wctype.h>

enum TokenType {
    NEWLINE,
    BLOCK_COMMENT,
    ERROR_SENTINEL,
    TRAILING_POINT_FLOAT,
    BODY_NEWLINE,
};

// Comments looked past after a newline, so a long run of comment lines stays linear.
#define MAX_LOOKAHEAD_COMMENTS 32

void *tree_sitter_odin_external_scanner_create(void) { return NULL; }

void tree_sitter_odin_external_scanner_destroy(void *payload) {}

unsigned tree_sitter_odin_external_scanner_serialize(void *payload, char *buffer) { return 0; }

void tree_sitter_odin_external_scanner_deserialize(void *payload, const char *buffer, unsigned length) {}

static void advance(TSLexer *lexer) { lexer->advance(lexer, false); }

static void skip(TSLexer *lexer) { lexer->advance(lexer, true); }

// Consumes the rest of a block comment after its opening `/*`. Block comments nest.
static bool block_comment_body(TSLexer *lexer) {
    unsigned depth = 1;
    while (!lexer->eof(lexer)) {
        int32_t c = lexer->lookahead;
        advance(lexer);
        if (c == '*' && lexer->lookahead == '/') {
            advance(lexer);
            if (--depth == 0) {
                return true;
            }
        } else if (c == '/' && lexer->lookahead == '*') {
            advance(lexer);
            depth++;
        }
    }
    return false;
}

static bool next_word_is(TSLexer *lexer, const char *word) {
    for (; *word != '\0'; word++) {
        if (lexer->lookahead != (int32_t)*word) {
            return false;
        }
        advance(lexer);
    }
    return lexer->lookahead != '_' && !iswalnum((wint_t)lexer->lookahead);
}

// A newline does not end a statement when the next line continues it.
static bool line_continues(TSLexer *lexer) {
    for (unsigned comments = 0; comments < MAX_LOOKAHEAD_COMMENTS; comments++) {
        while (iswspace((wint_t)lexer->lookahead)) {
            advance(lexer);
        }
        if (lexer->lookahead != '/') {
            break;
        }
        advance(lexer);
        if (lexer->lookahead == '/') {
            while (!lexer->eof(lexer) && lexer->lookahead != '\n') {
                advance(lexer);
            }
        } else if (lexer->lookahead == '*') {
            advance(lexer);
            block_comment_body(lexer);
        } else {
            return false;
        }
    }
    if (lexer->lookahead == 'e') {
        return next_word_is(lexer, "else");
    }
    if (lexer->lookahead == 'w') {
        return next_word_is(lexer, "where");
    }
    return false;
}

static bool is_digit(int32_t c) { return c >= '0' && c <= '9'; }

// Digits, a point, and neither a second point, a digit nor a name after it.
static bool trailing_point_float(TSLexer *lexer) {
    while (is_digit(lexer->lookahead) || lexer->lookahead == '_') {
        advance(lexer);
    }
    if (lexer->lookahead != '.') {
        return false;
    }
    advance(lexer);
    int32_t next = lexer->lookahead;
    return next != '.' && next != '_' && !iswalnum((wint_t)next);
}

bool tree_sitter_odin_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid_symbols) {
    if (valid_symbols[ERROR_SENTINEL]) {
        return false;
    }

    bool newline_matters = valid_symbols[NEWLINE] || valid_symbols[BODY_NEWLINE];
    while (iswspace((wint_t)lexer->lookahead) && (lexer->lookahead != '\n' || !newline_matters)) {
        skip(lexer);
    }

    if (newline_matters && lexer->lookahead == '\n') {
        // A run of blank lines is one token: ending it at the first would rescan the rest for each.
        lexer->mark_end(lexer);
        while (iswspace((wint_t)lexer->lookahead)) {
            bool line_end = lexer->lookahead == '\n';
            advance(lexer);
            if (line_end) {
                lexer->mark_end(lexer);
            }
        }
        if (line_continues(lexer)) {
            return false;
        }
        if (valid_symbols[BODY_NEWLINE] && lexer->lookahead == '{') {
            lexer->result_symbol = BODY_NEWLINE;
            return true;
        }
        lexer->result_symbol = NEWLINE;
        return valid_symbols[NEWLINE];
    }

    if (valid_symbols[TRAILING_POINT_FLOAT] && is_digit(lexer->lookahead)) {
        lexer->result_symbol = TRAILING_POINT_FLOAT;
        return trailing_point_float(lexer);
    }

    if (valid_symbols[BLOCK_COMMENT] && lexer->lookahead == '/') {
        advance(lexer);
        if (lexer->lookahead != '*') {
            return false;
        }
        advance(lexer);
        lexer->result_symbol = BLOCK_COMMENT;
        return block_comment_body(lexer);
    }

    return false;
}
