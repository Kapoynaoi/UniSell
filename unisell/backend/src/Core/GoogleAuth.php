<?php

declare(strict_types=1);

namespace UniSell\Core;

/**
 * Server-side Google OAuth 2.0 ID token verifier (pure PHP 8 + OpenSSL).
 *
 * Verifies RS256 signatures against Google's official JWKS certificates,
 * checks `aud`, `iss`, `exp`, and `email_verified === true`, and enforces
 * student domain (@dorsu.edu.ph) and server-side admin allowlist rules.
 */
final class GoogleAuth
{
    private const JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
    private const JWKS_CACHE_TTL = 3600;

    public static function clientId(): ?string
    {
        $value = trim(Config::string('GOOGLE_CLIENT_ID', ''));
        return $value !== '' ? $value : null;
    }

    public static function isDorsuStudentEmail(string $email): bool
    {
        $normalized = strtolower(trim($email));
        return (bool) preg_match('/^[^\s@]+@dorsu\.edu\.ph$/', $normalized);
    }

    /**
     * @return array<int, string>
     */
    public static function allowedAdminEmails(): array
    {
        $allowed = [];
        $rawList = Config::string('ADMIN_ALLOWED_EMAILS', '');
        $parts = preg_split('/[,;\r\n]+/', $rawList) ?: [];
        foreach ($parts as $part) {
            $normalized = strtolower(trim($part));
            if ($normalized !== '') {
                $allowed[$normalized] = true;
            }
        }

        $envAdminEmail = strtolower(trim(Config::string('ADMIN_EMAIL', '')));
        if ($envAdminEmail !== '') {
            $allowed[$envAdminEmail] = true;
        }

        return array_keys($allowed);
    }

    public static function isAllowedAdminEmail(string $email): bool
    {
        $normalized = strtolower(trim($email));
        if ($normalized === '') {
            return false;
        }

        if (in_array($normalized, self::allowedAdminEmails(), true)) {
            return true;
        }

        try {
            $statement = Database::connection()->prepare(
                'SELECT 1 FROM admin_allowlist WHERE email = :email AND is_active = 1 LIMIT 1',
            );
            $statement->execute([':email' => $normalized]);
            return $statement->fetchColumn() !== false;
        } catch (\Throwable) {
            return false;
        }
    }

    public static function hasAdminAllowlist(): bool
    {
        if (self::allowedAdminEmails() !== []) {
            return true;
        }

        try {
            $row = Database::connection()
                ->query('SELECT 1 FROM admin_allowlist WHERE is_active = 1 LIMIT 1')
                ->fetchColumn();
            return $row !== false;
        } catch (\Throwable) {
            return false;
        }
    }

    /**
     * @return array{sub: string, email: string, emailVerified: true, name: string, picture: ?string}
     */
    public static function verifyIdToken(string $idToken): array
    {
        $clientId = self::clientId();
        if ($clientId === null) {
            throw new HttpException(
                503,
                'Google Sign-In is not configured on the server. Set GOOGLE_CLIENT_ID first.',
            );
        }

        $trimmed = trim($idToken);
        if ($trimmed === '') {
            throw new HttpException(400, 'A Google ID token is required.');
        }

        $segments = explode('.', $trimmed);
        if (count($segments) !== 3) {
            throw new HttpException(401, 'Invalid or expired Google Sign-In token.');
        }

        [$headerB64, $payloadB64, $signatureB64] = $segments;
        $headerJson = self::base64UrlDecode($headerB64);
        $payloadJson = self::base64UrlDecode($payloadB64);
        $signature = self::base64UrlDecode($signatureB64);

        $header = json_decode($headerJson, true);
        $payload = json_decode($payloadJson, true);

        if (!is_array($header) || !is_array($payload) || $signature === '') {
            throw new HttpException(401, 'Invalid or expired Google Sign-In token.');
        }

        if (($header['alg'] ?? '') !== 'RS256' || !is_string($header['kid'] ?? null) || $header['kid'] === '') {
            throw new HttpException(401, 'Invalid or expired Google Sign-In token.');
        }

        $iss = (string) ($payload['iss'] ?? '');
        if ($iss !== 'https://accounts.google.com' && $iss !== 'accounts.google.com') {
            throw new HttpException(401, 'Invalid or expired Google Sign-In token.');
        }

        $aud = $payload['aud'] ?? null;
        if (!is_string($aud) || !hash_equals($clientId, $aud)) {
            throw new HttpException(401, 'Invalid or expired Google Sign-In token.');
        }

        $exp = $payload['exp'] ?? null;
        if (!is_numeric($exp) || (int) $exp < time()) {
            throw new HttpException(401, 'Invalid or expired Google Sign-In token.');
        }

        $jwk = self::findJwkByKid($header['kid']);
        if ($jwk === null || !function_exists('openssl_verify')) {
            throw new HttpException(401, 'Invalid or expired Google Sign-In token.');
        }

        $pem = self::rsaJwkToPem($jwk);
        if ($pem === null) {
            throw new HttpException(401, 'Invalid or expired Google Sign-In token.');
        }

        $verified = openssl_verify($headerB64 . '.' . $payloadB64, $signature, $pem, OPENSSL_ALGO_SHA256);
        if ($verified !== 1) {
            throw new HttpException(401, 'Invalid or expired Google Sign-In token.');
        }

        $sub = isset($payload['sub']) && is_string($payload['sub']) ? trim($payload['sub']) : '';
        $email = isset($payload['email']) && is_string($payload['email']) ? strtolower(trim($payload['email'])) : '';
        if ($sub === '' || $email === '') {
            throw new HttpException(401, 'Google token is missing required account details.');
        }

        if (($payload['email_verified'] ?? false) !== true) {
            throw new HttpException(403, 'Your Google account email address is not verified.');
        }

        $rawName = isset($payload['name']) && is_string($payload['name']) ? trim($payload['name']) : '';
        $displayName = $rawName !== '' ? $rawName : explode('@', $email)[0];
        $picture = isset($payload['picture']) && is_string($payload['picture']) && trim($payload['picture']) !== ''
            ? trim($payload['picture'])
            : null;

        return [
            'sub' => $sub,
            'email' => $email,
            'emailVerified' => true,
            'name' => $displayName,
            'picture' => $picture,
        ];
    }

    /**
     * @return array<string, mixed>|null
     */
    private static function findJwkByKid(string $kid): ?array
    {
        $keys = self::loadJwks(false);
        foreach ($keys as $key) {
            if (($key['kid'] ?? '') === $kid && ($key['kty'] ?? '') === 'RSA') {
                return $key;
            }
        }

        // Refresh once on key rotation miss.
        $freshKeys = self::loadJwks(true);
        foreach ($freshKeys as $key) {
            if (($key['kid'] ?? '') === $kid && ($key['kty'] ?? '') === 'RSA') {
                return $key;
            }
        }

        return null;
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    private static function loadJwks(bool $forceRefresh): array
    {
        $cacheDir = __DIR__ . '/../../storage/cache';
        $cacheFile = $cacheDir . '/google-jwks.json';

        if (!$forceRefresh && is_file($cacheFile)) {
            $age = time() - (int) @filemtime($cacheFile);
            if ($age >= 0 && $age < self::JWKS_CACHE_TTL) {
                $cached = json_decode((string) file_get_contents($cacheFile), true);
                if (is_array($cached) && isset($cached['keys']) && is_array($cached['keys'])) {
                    return $cached['keys'];
                }
            }
        }

        $context = stream_context_create([
            'http' => [
                'method' => 'GET',
                'timeout' => 8,
                'ignore_errors' => false,
            ],
            'ssl' => [
                'verify_peer' => true,
                'verify_peer_name' => true,
            ],
        ]);

        $raw = @file_get_contents(self::JWKS_URL, false, $context);
        if (!is_string($raw) || $raw === '') {
            return [];
        }

        $decoded = json_decode($raw, true);
        if (!is_array($decoded) || !isset($decoded['keys']) || !is_array($decoded['keys'])) {
            return [];
        }

        if (!is_dir($cacheDir)) {
            @mkdir($cacheDir, 0775, true);
        }
        @file_put_contents($cacheFile, $raw, LOCK_EX);

        return $decoded['keys'];
    }

    /**
     * Convert an RSA JWK (`n`, `e`) into a SubjectPublicKeyInfo PEM string.
     *
     * @param array<string, mixed> $jwk
     */
    private static function rsaJwkToPem(array $jwk): ?string
    {
        $nB64 = $jwk['n'] ?? null;
        $eB64 = $jwk['e'] ?? null;
        if (!is_string($nB64) || !is_string($eB64)) {
            return null;
        }

        $modulus = self::base64UrlDecode($nB64);
        $exponent = self::base64UrlDecode($eB64);
        if ($modulus === '' || $exponent === '') {
            return null;
        }

        $modulusDer = self::asn1Integer($modulus);
        $exponentDer = self::asn1Integer($exponent);
        $rsaPublicKey = self::asn1Sequence($modulusDer . $exponentDer);

        // AlgorithmIdentifier: rsaEncryption OID (1.2.840.113549.1.1.1) + NULL
        $algorithmIdentifier = "\x30\x0d\x06\x09\x2a\x86\x48\x86\xf7\x0d\x01\x01\x01\x05\x00";
        $subjectPublicKeyInfo = self::asn1Sequence(
            $algorithmIdentifier . self::asn1BitString($rsaPublicKey),
        );

        return "-----BEGIN PUBLIC KEY-----\n"
            . chunk_split(base64_encode($subjectPublicKeyInfo), 64, "\n")
            . "-----END PUBLIC KEY-----\n";
    }

    private static function asn1Length(int $length): string
    {
        if ($length < 0x80) {
            return chr($length);
        }

        $bytes = ltrim(pack('N', $length), "\x00");
        return chr(0x80 | strlen($bytes)) . $bytes;
    }

    private static function asn1Integer(string $value): string
    {
        $trimmed = ltrim($value, "\x00");
        if ($trimmed === '') {
            $trimmed = "\x00";
        }
        if ((ord($trimmed[0]) & 0x80) !== 0) {
            $trimmed = "\x00" . $trimmed;
        }

        return "\x02" . self::asn1Length(strlen($trimmed)) . $trimmed;
    }

    private static function asn1Sequence(string $content): string
    {
        return "\x30" . self::asn1Length(strlen($content)) . $content;
    }

    private static function asn1BitString(string $content): string
    {
        $payload = "\x00" . $content;
        return "\x03" . self::asn1Length(strlen($payload)) . $payload;
    }

    private static function base64UrlDecode(string $value): string
    {
        $padding = strlen($value) % 4;
        if ($padding > 0) {
            $value .= str_repeat('=', 4 - $padding);
        }

        $decoded = base64_decode(strtr($value, '-_', '+/'), true);
        return $decoded === false ? '' : $decoded;
    }
}
