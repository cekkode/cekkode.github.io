(function (root) {
    'use strict';

    const version = '0.11';
    const requiredRelTokens = ['nofollow', 'noopener', 'noreferrer'];

    function getGreetingPeriod(hour) {
        if (hour >= 5 && hour < 12) {
            return 'pagi';
        }
        if (hour >= 12 && hour < 15) {
            return 'siang';
        }
        if (hour >= 15 && hour < 18) {
            return 'sore';
        }
        return 'malam';
    }

    function capitalizeDomain(hostname) {
        return hostname
            .split('.')
            .map(part => (
                part.length > 3
                    ? part.charAt(0).toUpperCase() + part.slice(1)
                    : part
            ))
            .join('.');
    }

    function buildMessage({ hostname, pageUrl, title, hour = new Date().getHours() }) {
        const period = getGreetingPeriod(hour);
        const domain = capitalizeDomain(hostname);

        return `Selamat ${period} ${domain}, saya lihat di ${pageUrl} tentang "${title}". Mohon info lebih lanjut, terimakasih.`;
    }

    function isSupportedDestination(url) {
        if (url.protocol !== 'http:' && url.protocol !== 'https:') {
            return false;
        }

        const hostname = url.hostname.toLowerCase().replace(/\.$/, '');
        return hostname === 'wa.me'
            || hostname.startsWith('klik.')
            || hostname.startsWith('link.')
            || hostname.startsWith('what.');
    }

    function serializeUrl(url, originalHref) {
        if (originalHref.trim().startsWith('//')) {
            return `//${url.host}${url.pathname}${url.search}${url.hash}`;
        }
        return url.href;
    }

    function parseSupportedDestination(href, baseHref) {
        if (typeof href !== 'string' || href.trim() === '') {
            return null;
        }

        let destination;
        try {
            destination = new URL(href, baseHref);
        } catch {
            return null;
        }

        if (!isSupportedDestination(destination)) {
            return null;
        }

        return destination;
    }

    function enrichHref(href, message, baseHref) {
        const destination = parseSupportedDestination(href, baseHref);
        if (!destination) {
            return href;
        }

        destination.searchParams.set('text', message);
        return serializeUrl(destination, href);
    }

    function applyExternalLinkAttributes(link) {
        const relTokens = new Set(
            (link.getAttribute('rel') || '')
                .split(/\s+/)
                .filter(Boolean)
        );

        requiredRelTokens.forEach(token => relTokens.add(token));
        link.setAttribute('target', '_blank');
        link.setAttribute('rel', Array.from(relTokens).join(' '));
    }

    function enrichLinks(documentObject, windowObject, hour) {
        const pageUrl = windowObject.location.href;
        const message = buildMessage({
            hostname: windowObject.location.hostname,
            pageUrl,
            title: documentObject.title,
            hour
        });

        documentObject.querySelectorAll('a[href]').forEach(link => {
            const href = link.getAttribute('href');
            if (!parseSupportedDestination(href, pageUrl)) {
                return;
            }

            link.setAttribute('href', enrichHref(href, message, pageUrl));
            applyExternalLinkAttributes(link);
        });
    }

    const api = {
        version,
        applyExternalLinkAttributes,
        buildMessage,
        capitalizeDomain,
        enrichHref,
        enrichLinks,
        getGreetingPeriod,
        isSupportedDestination,
        parseSupportedDestination
    };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    }

    if (root && root.document) {
        const run = function () {
            console.log(`WA Enricher Version: ${version}`);
            enrichLinks(root.document, root);
        };

        if (root.document.readyState === 'loading') {
            root.document.addEventListener('DOMContentLoaded', run, { once: true });
        } else {
            run();
        }
    }
}(typeof window !== 'undefined' ? window : undefined));
