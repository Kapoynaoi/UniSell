<?php

declare(strict_types=1);

namespace UniSell\Core;

/**
 * Small rule-based validator (Week 9-10 and Week 14).
 *
 * Rules are strings like "required|max:200" so controllers stay readable.
 */
final class Validator
{
    /**
     * @param array<string, mixed> $data
     * @param array<string, string> $rules
     * @return array<string, string> field => message
     */
    public static function validate(array $data, array $rules): array
    {
        $errors = [];

        foreach ($rules as $field => $ruleString) {
            $value = $data[$field] ?? null;
            $isEmpty = $value === null || $value === '' || (is_array($value) && $value === []);

            foreach (explode('|', $ruleString) as $rule) {
                [$name, $parameter] = array_pad(explode(':', $rule, 2), 2, null);
                $name = trim((string) $name);

                if ($name === 'required') {
                    if ($isEmpty) {
                        $errors[$field] = self::label($field) . ' is required.';
                        break;
                    }
                    continue;
                }

                if ($isEmpty) {
                    continue;
                }

                switch ($name) {
                    case 'email':
                        if (!filter_var($value, FILTER_VALIDATE_EMAIL)) {
                            $errors[$field] = self::label($field) . ' must be a valid email.';
                        }
                        break;

                    case 'dorsu_email':
                        if (!filter_var($value, FILTER_VALIDATE_EMAIL) || !str_ends_with(strtolower((string) $value), '@dorsu.edu.ph')) {
                            $errors[$field] = 'Use your official @dorsu.edu.ph email.';
                        }
                        break;

                    case 'min':
                        $min = (int) $parameter;
                        $length = is_array($value) ? count($value) : mb_strlen((string) $value);
                        if ($length < $min) {
                            $errors[$field] = self::label($field) . " must be at least {$min} characters.";
                        }
                        break;

                    case 'max':
                        $max = (int) $parameter;
                        $length = is_array($value) ? count($value) : mb_strlen((string) $value);
                        if ($length > $max) {
                            $errors[$field] = self::label($field) . " must be at most {$max} characters.";
                        }
                        break;

                    case 'in':
                        $allowed = array_map('trim', explode(',', (string) $parameter));
                        if (!in_array((string) $value, $allowed, true)) {
                            $errors[$field] = self::label($field) . ' has an invalid value.';
                        }
                        break;

                    case 'numeric':
                        if (!is_numeric($value)) {
                            $errors[$field] = self::label($field) . ' must be a number.';
                        }
                        break;

                    case 'int':
                        if (filter_var($value, FILTER_VALIDATE_INT) === false) {
                            $errors[$field] = self::label($field) . ' must be a whole number.';
                        }
                        break;

                    case 'date':
                        if (strtotime((string) $value) === false) {
                            $errors[$field] = self::label($field) . ' must be a valid date.';
                        }
                        break;

                    case 'boolean':
                        if (filter_var($value, FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE) === null) {
                            $errors[$field] = self::label($field) . ' must be true or false.';
                        }
                        break;

                    case 'password':
                        $password = (string) $value;
                        if (
                            mb_strlen($password) < 8
                            || !preg_match('/[A-Za-z]/', $password)
                            || !preg_match('/\d/', $password)
                        ) {
                            $errors[$field] = 'Password must be at least 8 characters and include a letter and a number.';
                        }
                        break;

                    case 'array':
                        if (!is_array($value)) {
                            $errors[$field] = self::label($field) . ' must be a list.';
                        }
                        break;
                }
            }
        }

        return $errors;
    }

    /**
     * Throw a 422 with the first validation message.
     *
     * @param array<string, mixed> $data
     * @param array<string, string> $rules
     */
    public static function validateOrFail(array $data, array $rules): void
    {
        $errors = self::validate($data, $rules);
        if ($errors !== []) {
            throw new HttpException(422, (string) reset($errors));
        }
    }

    private static function label(string $field): string
    {
        return ucfirst(str_replace(['_', 'Id'], [' ', ' ID'], $field));
    }
}
