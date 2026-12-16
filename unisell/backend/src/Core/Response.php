<?php

declare(strict_types=1);

namespace UniSell\Core;

/**
 * JSON / text HTTP response.
 */
final class Response
{
    /** @param array<string, string> $headers */
    public function __construct(
        public int $status = 200,
        public mixed $body = null,
        public array $headers = [],
    ) {
    }

    public static function json(mixed $data, int $status = 200): self
    {
        return new self($status, $data, ['Content-Type' => 'application/json; charset=utf-8']);
    }

    public static function error(string $message, int $status = 400, array $extra = []): self
    {
        return self::json(['error' => $message] + $extra, $status);
    }

    public static function noContent(): self
    {
        return new self(204, null);
    }

    public static function text(string $body, string $contentType = 'text/plain; charset=utf-8'): self
    {
        return new self(200, $body, ['Content-Type' => $contentType]);
    }

    public function withHeader(string $name, string $value): self
    {
        $this->headers[$name] = $value;
        return $this;
    }

    public function send(): void
    {
        http_response_code($this->status);

        foreach ($this->headers as $name => $value) {
            header($name . ': ' . $value);
        }

        if ($this->status === 204 || $this->body === null) {
            return;
        }

        if (is_string($this->body)) {
            echo $this->body;
            return;
        }

        echo json_encode(
            $this->body,
            JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_PRESERVE_ZERO_FRACTION,
        );
    }
}
