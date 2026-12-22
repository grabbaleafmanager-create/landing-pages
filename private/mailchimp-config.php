<?php
// Mailchimp settings. This file belongs above the website
// folder, NOT in the website folder. Nothing in the website can open it as a URL.
//
// Upload it with the placeholders below, then paste the real values in on the server
//
// Never share the key, never put it in index.html or script.js. If it ever leaks,

return [
    // Mailchimp > Account > Extras > API keys. It ends in a dash and a code, like ...-us21
    'api_key' => 'PASTE_API_KEY_HERE',

    // Mailchimp > Audience > Settings > Audience name and defaults > Audience ID
    'list_id' => 'PASTE_AUDIENCE_ID_HERE',

    // true  = people get an email and must confirm before they are subscribed
    // false = people are subscribed straight away
    'double_opt_in' => false,

    // Eventbrite > your API key's details > Private token (used by eventbrite.php)
    'eventbrite_token' => 'PASTE_EVENTBRITE_TOKEN',

    // Only requests coming from these sites are accepted
    'allowed_hosts' => ['grabbagang420.com', 'www.grabbagang420.com'],
];
