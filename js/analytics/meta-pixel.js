/**
 * ===============================================================
 * MAYO Meta Pixel & Conversions API Integration Module
 * Specialist: AGENT 2 - Meta Pixel & Conversions API Specialist
 * ===============================================================
 */

(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define(['../config/env'], factory);
    } else if (typeof module === 'object' && module.exports) {
        module.exports = factory(require('../config/env'));
    } else {
        root.MayoMetaPixel = factory(root.MAYO_ENV);
    }
}(typeof self !== 'undefined' ? self : this, function (env) {
    'use strict';

    const config = env || (typeof window !== 'undefined' && window.MAYO_ENV) || {
        analytics: {
            metaPixelId: '1014028085086567',
            secondaryMetaPixelId: '1122339880588863',
            currency: 'EGP',
            debugLogging: true
        }
    };

    let initialized = false;
    let currentPixelId = null;

    /**
     * Initializes the official Meta Pixel snippet asynchronously
     */
    function init(pixelId, advancedMatching = {}) {
        if (typeof window === 'undefined') return;
        if (initialized) return;

        currentPixelId = pixelId || config.analytics.metaPixelId;
        if (!currentPixelId || currentPixelId === 'TEST_META_PIXEL_ID') {
            if (config.analytics.debugLogging) {
                console.warn('[Meta Pixel] Operating in Sandbox / Test mode with pixel ID:', currentPixelId);
            }
        }

        /* Standard Meta Pixel Base Code */
        /* eslint-disable */
        (function(f,b,e,v,n,t,s) {
            if (f.fbq) return;
            n = f.fbq = function() {
                n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments);
            };
            if (!f._fbq) f._fbq = n;
            n.push = n;
            n.loaded = !0;
            n.version = '2.0';
            n.queue = [];
            t = b.createElement(e);
            t.async = !0;
            t.src = v;
            s = b.getElementsByTagName(e)[0];
            s.parentNode.insertBefore(t, s);
        })(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');
        /* eslint-enable */

        if (window.fbq) {
            // Apply advanced matching parameters if supplied (e.g. hashed email/phone)
            window.fbq('init', currentPixelId, advancedMatching);
            if (config.analytics.secondaryMetaPixelId && config.analytics.secondaryMetaPixelId !== currentPixelId) {
                window.fbq('init', config.analytics.secondaryMetaPixelId);
            }
            initialized = true;

            if (config.analytics.debugLogging) {
                console.log(`[Meta Pixel] Initialized with ID: ${currentPixelId}`);
            }
        }
    }

    /**
     * Core wrapper to track Meta standard or custom event with deduplication eventID
     */
    function track(eventName, params = {}, eventId = null) {
        if (typeof window === 'undefined') return;
        if (!initialized) {
            init();
        }

        const options = {};
        if (eventId) {
            options.eventID = eventId;
        }

        // Attach test event code in dev/staging environments
        if (config.analytics.metaTestEventCode) {
            params.test_event_code = config.analytics.metaTestEventCode;
        }

        if (window.fbq) {
            if (options.eventID) {
                window.fbq('track', eventName, params, options);
            } else {
                window.fbq('track', eventName, params);
            }
            if (config.analytics.debugLogging) {
                console.log(`[Meta Pixel] fbq('track', '${eventName}', params, ${JSON.stringify(options)}):`, params);
            }
        }
    }

    /**
     * Track Custom Meta Event
     */
    function trackCustom(eventName, params = {}, eventId = null) {
        if (typeof window === 'undefined') return;
        if (!initialized) init();

        const options = eventId ? { eventID: eventId } : {};
        if (config.analytics.metaTestEventCode) {
            params.test_event_code = config.analytics.metaTestEventCode;
        }

        if (window.fbq) {
            if (options.eventID) {
                window.fbq('trackCustom', eventName, params, options);
            } else {
                window.fbq('trackCustom', eventName, params);
            }
        }
    }

    return {
        init: init,
        track: track,
        trackCustom: trackCustom,
        isInitialized: () => initialized,
        getPixelId: () => currentPixelId
    };
}));
