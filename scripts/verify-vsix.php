<?php

declare(strict_types=1);

function requireCondition(bool $condition, string $message): void
{
    if (!$condition) {
        throw new RuntimeException($message);
    }
}

try {
    $root = dirname(__DIR__);
    $localPackage = json_decode(file_get_contents("$root/package.json"), true, flags: JSON_THROW_ON_ERROR);
    $version = $localPackage['version'];
    $publisher = 'WebSign-Dev';
    $name = 'sillbeam-for-vs-code';
    $engine = $localPackage['engines']['vscode'];
    $vsix = $argv[1] ?? "$root/$name-$version.vsix";
    $expected = [
        '[Content_Types].xml',
        'extension.vsixmanifest',
        'extension/package.json',
        'extension/package.nls.json',
        'extension/package.nls.de.json',
        'extension/readme.md',
        'extension/changelog.md',
        'extension/LICENSE.txt',
        'extension/THIRD_PARTY_NOTICES.md',
        'extension/resources/icon.png',
        'extension/resources/sillbeam.svg',
        'extension/l10n/bundle.l10n.json',
        'extension/l10n/bundle.l10n.de.json',
        'extension/dist/extension.js',
    ];
    $zip = new ZipArchive();
    requireCondition($zip->open($vsix, ZipArchive::RDONLY | ZipArchive::CHECKCONS) === true, 'Unable to open a consistent VSIX archive.');
    $entries = [];
    for ($index = 0; $index < $zip->numFiles; $index++) {
        $stat = $zip->statIndex($index);
        requireCondition($stat !== false, 'Unreadable archive entry.');
        $entry = $stat['name'];
        requireCondition(in_array($entry, $expected, true), "Unexpected archive entry: $entry");
        requireCondition(!isset($entries[$entry]), "Duplicate archive entry: $entry");
        requireCondition($zip->getExternalAttributesIndex($index, $os, $attributes), "Unreadable archive attributes: $entry");
        requireCondition($os !== ZipArchive::OPSYS_UNIX || (($attributes >> 16) & 0o170000) !== 0o120000, "Symbolic link in archive: $entry");
        requireCondition($stat['size'] > 0 && $stat['size'] <= 4 * 1024 * 1024, "Unexpected archive entry size: $entry");
        $contents = $zip->getFromIndex($index);
        requireCondition(
            $contents !== false && strlen($contents) === $stat['size'] && crc32($contents) === $stat['crc'],
            "Archive integrity check failed: $entry",
        );
        $entries[$entry] = $contents;
    }
    $zip->close();
    $missing = array_diff($expected, array_keys($entries));
    requireCondition(!$missing, 'Missing archive entries: ' . implode(', ', $missing));

    $package = json_decode($entries['extension/package.json'], true, flags: JSON_THROW_ON_ERROR);
    requireCondition(
        !isset($package['imports']['#core-report-validators']) && !isset($package['imports']['#core-live-validators']),
        'Build-only validator mappings must stay out of the VSIX manifest.',
    );
    requireCondition(
        $package['publisher'] === $publisher && $package['name'] === $name && $package['version'] === $version
        && $package['engines']['vscode'] === $engine && $package['main'] === './dist/extension.js'
        && $package['license'] === 'MIT' && $package['icon'] === 'resources/icon.png' && $package['l10n'] === './l10n'
        && $package['capabilities']['virtualWorkspaces'] === false
        && $package['capabilities']['untrustedWorkspaces']['supported'] === false,
        'Unexpected extension identity, version, engine, entry point or workspace capabilities.',
    );
    $xml = $entries['extension.vsixmanifest'];
    requireCondition(!str_contains($xml, '<!DOCTYPE'), 'Unexpected DOCTYPE in VSIX manifest.');
    $manifest = simplexml_load_string($xml, options: LIBXML_NONET | LIBXML_NOERROR | LIBXML_NOWARNING);
    requireCondition($manifest !== false, 'Invalid VSIX manifest XML.');
    $manifest->registerXPathNamespace('v', 'http://schemas.microsoft.com/developer/vsx-schema/2011');
    $identity = $manifest->xpath('/v:PackageManifest/v:Metadata/v:Identity');
    $targets = $manifest->xpath('/v:PackageManifest/v:Installation/v:InstallationTarget');
    $properties = $manifest->xpath('/v:PackageManifest/v:Metadata/v:Properties/v:Property[@Id="Microsoft.VisualStudio.Code.Engine"]');
    requireCondition(
        count($identity) === 1 && (string) $identity[0]['Publisher'] === $publisher
        && (string) $identity[0]['Id'] === $name && (string) $identity[0]['Version'] === $version
        && count($targets) === 1 && (string) $targets[0]['Id'] === 'Microsoft.VisualStudio.Code'
        && count($properties) === 1 && (string) $properties[0]['Value'] === $engine,
        'VSIX manifest does not match the release identity, engine or installation target.',
    );
    $homepage = $localPackage['homepage'];
    $learnLink = $manifest->xpath('/v:PackageManifest/v:Metadata/v:Properties/v:Property[@Id="Microsoft.VisualStudio.Services.Links.Learn"]');
    requireCondition(
        $package['homepage'] === $homepage
        && count($learnLink) === 1 && (string) $learnLink[0]['Value'] === $homepage,
        'Packaged homepage metadata differs from the extension homepage.',
    );

    $bundle = $entries['extension/dist/extension.js'];
    requireCondition(!str_contains($bundle, '//# sourceMappingURL='), 'Release bundle refers to a source map.');
    requireCondition(!preg_match('~require\\(["\x27]#core-(?:report|live)-validators["\x27]\\)~', $bundle), 'The release must include its standalone validators.');
    preg_match_all('~^// (?:[^\n]*/)?node_modules/((?:@[^/]+/)?[^/\n]+)/~m', $bundle, $matches);
    $dependencies = array_unique($matches[1]);
    requireCondition(in_array('ajv-formats', $dependencies, true) && in_array('saxes', $dependencies, true), 'Expected bundled dependencies are missing.');
    requireCondition(!in_array('fast-uri', $dependencies, true), 'The release must use standalone validators without fast-uri.');
    requireCondition(!preg_match('~^// [^\n]*node_modules/ajv/dist/(?:compile/|core\.js)~m', $bundle), 'The Ajv compiler must stay out of the release bundle.');

    foreach ([
        'package.json', 'package.nls.json', 'package.nls.de.json', 'THIRD_PARTY_NOTICES.md',
        'resources/icon.png', 'resources/sillbeam.svg', 'l10n/bundle.l10n.json',
        'l10n/bundle.l10n.de.json', 'dist/extension.js',
    ] as $file) {
        requireCondition($entries["extension/$file"] === file_get_contents("$root/$file"), "Packaged file differs from the build: $file");
    }
    requireCondition($entries['extension/LICENSE.txt'] === file_get_contents("$root/LICENSE"), 'Packaged license differs from LICENSE.');
    $repository = preg_replace('/\.git$/', '', $localPackage['repository']['url']);
    $readme = $entries['extension/readme.md'];
    requireCondition(str_contains($readme, "$repository/raw/HEAD/resources/icon.png"), 'Packaged README logo is missing or points to the wrong repository.');
    requireCondition(
        str_contains($readme, "href=\"$homepage\"") && str_contains($readme, "]($homepage)"),
        'Packaged README is missing the Sillbeam homepage links.',
    );
    requireCondition(str_contains($readme, "$repository/blob/HEAD/docs/README.md"), 'Packaged README documentation link was not rewritten.');
    requireCondition(str_contains($readme, "https://marketplace.visualstudio.com/items?itemName=$publisher.$name"), 'Packaged README Marketplace identity is missing.');
    preg_match_all('/^\[([a-z-]+-shield)\]: (.+)$/m', file_get_contents("$root/README.md"), $badges, PREG_SET_ORDER);
    foreach ($badges as $badge) {
        requireCondition(str_contains($readme, $badge[0]), "Packaged README badge changed: {$badge[1]}");
    }
    foreach (['extension/readme.md', 'extension/changelog.md'] as $document) {
        preg_match_all('/\]\(([^\s)]+)\)|(?:src|href)="([^"]+)"/', $entries[$document], $links, PREG_SET_ORDER);
        foreach ($links as $link) {
            $target = $link[1] !== '' ? $link[1] : $link[2];
            requireCondition((bool) preg_match('/^(?:https?:\/\/|mailto:|#)/', $target), "Unrewritten documentation link in $document: $target");
        }
    }
    requireCondition(str_contains($entries['extension/changelog.md'], "## $version"), 'Packaged changelog does not cover the manifest version.');
    $headings = preg_split('/\R/', $entries['extension/THIRD_PARTY_NOTICES.md']);
    foreach ($dependencies as $dependency) {
        requireCondition(in_array("## $dependency", $headings, true), "Missing third-party notice: $dependency");
    }

    echo "PASS: $publisher.$name $version, VS Code $engine, " . count($entries) . " verified VSIX entries.\n";
    foreach ($expected as $entry) {
        echo "$entry (" . strlen($entries[$entry]) . " bytes)\n";
    }
    echo hash_file('sha256', $vsix) . "  " . basename($vsix) . "\n";
} catch (Throwable $error) {
    fwrite(STDERR, "VSIX verification failed: " . $error->getMessage() . "\n");
    exit(1);
}
