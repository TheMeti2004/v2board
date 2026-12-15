<?php

namespace App\Support;

class CodeExport
{
    /** Keep commas, quotes and line breaks inside a single spreadsheet cell. */
    public static function row(array $values): string
    {
        $cells = array_map(static function ($value) {
            $text = (string) $value;
            if (preg_match('/^\s*[=+@-]/', $text)) {
                $text = "'" . $text;
            }
            return '"' . str_replace('"', '""', $text) . '"';
        }, $values);

        return implode(',', $cells) . "\r\n";
    }
}
