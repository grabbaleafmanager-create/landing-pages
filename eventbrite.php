<?php
// Event details for the page: name, date and description, read from Eventbrite.
// The private token is kept in a file above the website folder and never reaches the browser.
// The answer is saved for a few minutes, so page visits don't each call Eventbrite.
// If Eventbrite can't be reached, the last saved answer is used.

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
ini_set('display_errors', '0');

const CONFIG_FILE = '/home/grabbagang420/private/mailchimp-config.php'; // holds the Eventbrite token too
const CACHE_FILE  = '/home/grabbagang420/private/eventbrite-cache.json';
const EVENT_ID    = '2006449130361';
const API_BASE    = 'https://www.eventbriteapi.com/v3/events/';
const CACHE_SECONDS = 600; // how long before Eventbrite is asked again
const RETRY_SECONDS = 60;  // after a failure, wait this long before asking again

function send($status, $body, $maxAge) {
    http_response_code($status);
    header($maxAge ? 'Cache-Control: public, max-age=' . $maxAge : 'Cache-Control: no-store');
    echo $body;
    exit;
}

function unavailable() {
    send(503, json_encode(['ok' => false]), 0);
}

// returns the decoded answer, or null (details go to the server's error log only)
function eventbrite($path, $token) {
    $curl = curl_init(API_BASE . EVENT_ID . $path);
    curl_setopt_array($curl, [
        CURLOPT_HTTPHEADER     => ['Authorization: Bearer ' . $token],
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 3,
        CURLOPT_TIMEOUT        => 6,
    ]);
    $body = curl_exec($curl);
    $code = (int) curl_getinfo($curl, CURLINFO_HTTP_CODE);
    $result = is_string($body) ? json_decode($body, true) : null;
    if ($code !== 200 || !is_array($result)) {
        error_log('[eventbrite] ' . $code . ' ' . curl_error($curl) . ' ' . substr((string) $body, 0, 300));
        return null;
    }
    return $result;
}

$saved = is_readable(CACHE_FILE) ? (string) file_get_contents(CACHE_FILE) : '';
if ($saved !== '' && time() - filemtime(CACHE_FILE) < CACHE_SECONDS) {
    send(200, $saved, 60);
}

// after a failure, don't make every visitor wait for another try
$failFile = CACHE_FILE . '.failed';
if (is_file($failFile) && time() - filemtime($failFile) < RETRY_SECONDS) {
    if ($saved !== '') send(200, $saved, 60);
    unavailable();
}

$config = is_readable(CONFIG_FILE) ? include CONFIG_FILE : null;
$token = is_array($config) ? ($config['eventbrite_token'] ?? '') : '';
if ($token === '' || strpos($token, 'PASTE_') === 0) {
    error_log('[eventbrite] token missing or not filled in: ' . CONFIG_FILE);
    unavailable();
}

$event = eventbrite('/?expand=venue', $token);
$description = $event ? eventbrite('/description/', $token) : null;

if (!$description || empty($event['name']['text']) || empty($event['start']['local'])) {
    @touch($failFile);
    if ($saved !== '') send(200, $saved, 60);
    unavailable();
}

// venue is optional: an event can be online or have no place set yet
$venue = null;
$v = $event['venue'] ?? null;
if (is_array($v) && !empty($v['address'])) {
    $a = $v['address'];
    $cityLine = trim(($a['city'] ?? '') . (empty($a['region']) ? '' : ', ' . $a['region']) . ' ' . ($a['postal_code'] ?? ''));
    $lines = array_values(array_filter([$a['address_1'] ?? '', $a['address_2'] ?? '', $cityLine]));
    if ($lines) {
        $venue = [
            'name'  => (string) ($v['name'] ?? ''),
            'lines' => $lines,
            'map'   => implode(' ', $lines),
        ];
    }
}

$body = json_encode([
    'ok'          => true,
    'name'        => $event['name']['text'],
    'start'       => $event['start']['local'], // the event's own time zone, e.g. 2027-04-20T20:00:00
    'venue'       => $venue,
    'description' => (string) ($description['description'] ?? ''),
]);
@file_put_contents(CACHE_FILE, $body, LOCK_EX);
@unlink($failFile);
send(200, $body, 60);
