<?php
// Newsletter signup. The page posts an email address here; this file adds it to Mailchimp.
// The API key is kept in a file above the website folder and never reaches the browser.
// Visitors only ever see the short messages below, never Mailchimp's own errors.

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
ini_set('display_errors', '0');

const CONFIG_FILE = '/home/grabbagang420/private/mailchimp-config.php';
const MAX_PER_WINDOW = 5;   // signups allowed per visitor...
const WINDOW_SECONDS = 600; // ...in this many seconds
const SIGNUP_TAG = '420-party-landing-page';

function reply($status, $ok, $message) {
    http_response_code($status);
    echo json_encode(['ok' => $ok, 'message' => $message]);
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    header('Allow: POST');
    reply(405, false, 'Method not allowed.');
}

$config = is_readable(CONFIG_FILE) ? include CONFIG_FILE : null;
if (!is_array($config) || empty($config['api_key']) || empty($config['list_id'])
    || strpos($config['api_key'], 'PASTE_') === 0 || strpos($config['list_id'], 'PASTE_') === 0) {
    error_log('[subscribe] Mailchimp config missing or not filled in: ' . CONFIG_FILE);
    reply(500, false, 'Signup is not available right now. Please try again later.');
}

// only accept requests that come from our own pages
$from = $_SERVER['HTTP_ORIGIN'] ?? ($_SERVER['HTTP_REFERER'] ?? '');
$host = strtolower((string) parse_url($from, PHP_URL_HOST));
$allowed = array_map('strtolower', $config['allowed_hosts'] ?? []);
if ($host === '' || !in_array($host, $allowed, true)) {
    reply(403, false, 'Request not allowed.');
}

// hidden field that people never see: bots fill it in. Pretend it worked.
if (!empty($_POST['company'])) {
    reply(200, true, "You're on the list.");
}

// a few signups per visitor, so the form can't be used to flood Mailchimp
$ip = $_SERVER['REMOTE_ADDR'] ?? 'unknown';
$rateFile = sys_get_temp_dir() . '/mc-rate-' . hash('sha256', $ip . $config['list_id']);
$now = time();
$recent = [];
if (is_readable($rateFile)) {
    $saved = json_decode((string) file_get_contents($rateFile), true);
    if (is_array($saved)) {
        $recent = array_values(array_filter($saved, function ($t) use ($now) {
            return is_int($t) && $t > $now - WINDOW_SECONDS;
        }));
    }
}
if (count($recent) >= MAX_PER_WINDOW) {
    reply(429, false, 'Too many tries. Please wait a few minutes.');
}
$recent[] = $now;
file_put_contents($rateFile, json_encode($recent), LOCK_EX);

$email = trim((string) ($_POST['email'] ?? ''));
if ($email === '' || strlen($email) > 254 || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
    reply(422, false, 'Please enter a valid email address.');
}

// the data centre (us21, etc.) is the part of the key after the dash
$parts = explode('-', $config['api_key']);
$dc = strtolower(end($parts));
if (!preg_match('/^[a-z]{2}[0-9]+$/', $dc) || !preg_match('/^[A-Za-z0-9]+$/', $config['list_id'])) {
    error_log('[subscribe] Mailchimp key or audience ID looks wrong');
    reply(500, false, 'Signup is not available right now. Please try again later.');
}

// add or update the person; PUT is safe to repeat and never re-subscribes someone who unsubscribed
$url = 'https://' . $dc . '.api.mailchimp.com/3.0/lists/' . $config['list_id']
     . '/members/' . md5(strtolower($email));
$curl = curl_init($url);
curl_setopt_array($curl, [
    CURLOPT_CUSTOMREQUEST  => 'PUT',
    CURLOPT_USERPWD        => 'anystring:' . $config['api_key'],
    CURLOPT_HTTPHEADER     => ['Content-Type: application/json'],
    CURLOPT_POSTFIELDS     => json_encode([
        'email_address' => $email,
        'status_if_new' => !empty($config['double_opt_in']) ? 'pending' : 'subscribed',
    ]),
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_CONNECTTIMEOUT => 5,
    CURLOPT_TIMEOUT        => 10,
]);
$body = curl_exec($curl);
$code = (int) curl_getinfo($curl, CURLINFO_HTTP_CODE);
$fail = curl_error($curl);
curl_close($curl);

$result = is_string($body) ? json_decode($body, true) : null;
if ($code !== 200 || !is_array($result)) {
    // the details go to the server's error log only
    error_log('[subscribe] Mailchimp ' . $code . ' ' . $fail . ' ' . substr((string) $body, 0, 300));
    reply(502, false, "We couldn't sign you up right now. Please try again later.");
}

$status = $result['status'] ?? '';

// tag everyone who signs up here; a separate call, so people already in the audience get it too
if ($status === 'pending' || $status === 'subscribed') {
    $curl = curl_init($url . '/tags');
    curl_setopt_array($curl, [
        CURLOPT_POST           => true,
        CURLOPT_USERPWD        => 'anystring:' . $config['api_key'],
        CURLOPT_HTTPHEADER     => ['Content-Type: application/json'],
        CURLOPT_POSTFIELDS     => json_encode([
            'tags' => [['name' => SIGNUP_TAG, 'status' => 'active']],
        ]),
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 5,
        CURLOPT_TIMEOUT        => 10,
    ]);
    $tagBody = curl_exec($curl);
    $tagCode = (int) curl_getinfo($curl, CURLINFO_HTTP_CODE);
    // success is 204 with no body. They're signed up either way, so a failure is only logged
    if ($tagCode !== 204) {
        error_log('[subscribe] Mailchimp tag ' . $tagCode . ' ' . curl_error($curl) . ' ' . substr((string) $tagBody, 0, 300));
    }
}

if ($status === 'pending') {
    reply(200, true, 'Almost there! Check your inbox to confirm your email.');
}
if ($status === 'subscribed') {
    reply(200, true, "You're on the list.");
}
// unsubscribed or cleaned earlier: they have to rejoin themselves, we can't add them again
reply(200, false, "We couldn't add this email. Please contact us.");
