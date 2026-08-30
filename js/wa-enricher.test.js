'use strict';

const assert = require('node:assert/strict');
const {
    buildMessage,
    classifyLinkIntent,
    enrichHref,
    enrichLinks
} = require('./wa-enricher.js');

const baseHref = 'https://cubicle.kaca.co.id/produk?jenis=kaca';
const unicodeMessage = buildMessage({
    hostname: 'cubicle.kaca.co.id',
    pageUrl: baseHref,
    title: 'Cubicle Kaca — ukuran & harga',
    hour: 9
});

function parsed(href) {
    return new URL(href, baseHref);
}

function assertSingleMessage(href, expectedMessage = unicodeMessage) {
    const url = parsed(href);
    assert.equal(url.searchParams.getAll('text').length, 1);
    assert.equal(url.searchParams.get('text'), expectedMessage);
    return url;
}

const tracked = enrichHref('https://klik.example.id/konsultasi', unicodeMessage, baseHref);
assertSingleMessage(tracked);

const withExistingQuery = enrichHref(
    'https://link.example.id/chat?utm_source=site&campaign=kaca#form',
    unicodeMessage,
    baseHref
);
const existingQueryUrl = assertSingleMessage(withExistingQuery);
assert.equal(existingQueryUrl.searchParams.get('utm_source'), 'site');
assert.equal(existingQueryUrl.searchParams.get('campaign'), 'kaca');
assert.equal(existingQueryUrl.hash, '#form');

const replacedText = enrichHref(
    'https://what.example.id/chat?text=lama&source=hero&text=lebih-lama',
    unicodeMessage,
    baseHref
);
const replacedTextUrl = assertSingleMessage(replacedText);
assert.equal(replacedTextUrl.searchParams.get('source'), 'hero');

const waMe = enrichHref('https://wa.me/628111542354', unicodeMessage, baseHref);
assert.equal(assertSingleMessage(waMe).pathname, '/628111542354');

const waMeWithQuery = enrichHref(
    'https://wa.me/628111542354?utm_medium=button',
    unicodeMessage,
    baseHref
);
assert.equal(assertSingleMessage(waMeWithQuery).searchParams.get('utm_medium'), 'button');

const protocolRelative = enrichHref('//wa.me/628111542354?ref=footer', unicodeMessage, baseHref);
assert.match(protocolRelative, /^\/\/wa\.me\//);
assert.equal(assertSingleMessage(protocolRelative).searchParams.get('ref'), 'footer');

assert.equal(
    enrichHref('https://example.com/contact?text=keep-me', unicodeMessage, baseHref),
    'https://example.com/contact?text=keep-me'
);
assert.equal(
    enrichHref('javascript:alert(1)', unicodeMessage, baseHref),
    'javascript:alert(1)'
);

const once = enrichHref('https://klik.example.id/chat?ref=hero', unicodeMessage, baseHref);
const twice = enrichHref(once, unicodeMessage, baseHref);
assert.equal(twice, once);
assertSingleMessage(twice);

class FakeNode {
    constructor(attributes) {
        this.attributes = { ...attributes };
    }

    getAttribute(name) {
        return Object.hasOwn(this.attributes, name) ? this.attributes[name] : null;
    }

    setAttribute(name, value) {
        this.attributes[name] = value;
    }
}

class FakeLink extends FakeNode {
    constructor(attributes, options = {}) {
        super(attributes);
        this.closestSelectors = new Set(options.closestSelectors || []);
        this.descendants = options.descendants || [];
    }

    closest(selector) {
        return selector
            .split(',')
            .some(item => this.closestSelectors.has(item.trim()))
            ? this
            : null;
    }

    querySelectorAll() {
        return this.descendants;
    }
}

const supportedLinks = [
    new FakeLink({
        href: 'https://wa.me/628111542354?source=cta',
        rel: 'sponsored'
    }, {
        closestSelectors: ['.whatsapp-floating'],
        descendants: [new FakeNode({ src: '/whatsapp-icon.png', alt: 'whatsapp' })]
    }),
    new FakeLink({ href: 'https://klik.example.id/💬-chat' }),
    new FakeLink({ href: 'https://link.example.id/chat' }),
    new FakeLink({ href: 'https://what.example.id/chat' })
];
const trackedTelephone = new FakeLink({
    href: 'https://klik.example.id/📞-call'
}, {
    closestSelectors: ['.tlp-floating'],
    descendants: [new FakeNode({ src: '/phone-icon.png', alt: 'whatsapp' })]
});
const directTelephone = new FakeLink({
    href: 'tel:+628111542354',
    target: '_self'
}, {
    closestSelectors: ['.tlp-floating']
});
const conflictingLink = new FakeLink({
    href: 'https://wa.me/628111542354'
}, {
    closestSelectors: ['.tlp-floating'],
    descendants: [new FakeNode({ src: '/whatsapp-icon.png' })]
});
const unrelatedLink = new FakeLink({
    href: 'https://example.com/about',
    target: '_self'
});
const fakeDocument = {
    title: 'Cubicle Kaca — ukuran & harga',
    querySelectorAll() {
        return [
            ...supportedLinks,
            trackedTelephone,
            directTelephone,
            conflictingLink,
            unrelatedLink
        ];
    }
};
const fakeWindow = {
    location: {
        href: baseHref,
        hostname: 'cubicle.kaca.co.id'
    }
};

enrichLinks(fakeDocument, fakeWindow, 9);
const firstDocumentHrefs = supportedLinks.map(link => link.getAttribute('href'));
supportedLinks.forEach(link => {
    assert.equal(link.getAttribute('target'), '_blank');
    assert.equal(link.getAttribute('onclick'), null);
    assertSingleMessage(link.getAttribute('href'));
});
assert.deepEqual(
    new Set(supportedLinks[0].getAttribute('rel').split(/\s+/)),
    new Set(['sponsored', 'nofollow', 'noopener', 'noreferrer'])
);
assert.equal(unrelatedLink.getAttribute('href'), 'https://example.com/about');
assert.equal(unrelatedLink.getAttribute('target'), '_self');
assert.equal(trackedTelephone.getAttribute('href'), 'https://klik.example.id/📞-call');
assert.equal(trackedTelephone.getAttribute('target'), null);
assert.equal(directTelephone.getAttribute('href'), 'tel:+628111542354');
assert.equal(directTelephone.getAttribute('target'), '_self');
assert.equal(conflictingLink.getAttribute('href'), 'https://wa.me/628111542354');
assert.equal(conflictingLink.getAttribute('target'), null);
assert.equal(classifyLinkIntent(trackedTelephone, trackedTelephone.getAttribute('href'), baseHref), 'telephone');
assert.equal(classifyLinkIntent(directTelephone, directTelephone.getAttribute('href'), baseHref), 'telephone');
assert.equal(classifyLinkIntent(conflictingLink, conflictingLink.getAttribute('href'), baseHref), 'ambiguous');

enrichLinks(fakeDocument, fakeWindow, 9);
assert.deepEqual(
    supportedLinks.map(link => link.getAttribute('href')),
    firstDocumentHrefs
);
firstDocumentHrefs.forEach(href => assertSingleMessage(href));

console.log('wa-enricher v0.12 tests passed');
