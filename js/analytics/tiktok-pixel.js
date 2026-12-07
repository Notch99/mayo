/**
 * ===============================================================
 * MAYO TikTok Pixel & Events API Integration Module
 * Specialist: AGENT 3 - TikTok Pixel & Events API Specialist
 * ===============================================================
 */

(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define(['../config/env'], factory);
    } else if (typeof module === 'object' && module.exports) {
        module.exports = factory(require('../config/env'));
    } else {
        root.MayoTikTokPixel = factory(root.MAYO_ENV);
    }
}(typeof self !== 'undefined' ? self : this, function (env) {
    'use strict';

    const config = env || (typeof window !== 'undefined' && window.MAYO_ENV) || {
        analytics: {
            tiktokPixelId: 'DC02MMRC77U8M2UV6D8G',
            currency: 'EGP',
            debugLogging: true
        }
    };

    let initialized = false;
    let currentPixelId = null;

    /**
     * Initializes official TikTok Pixel snippet asynchronously
     */
    function init(pixelId, advancedMatching = {}) {
        if (typeof window === 'undefined') return;
        if (initialized) return;

        currentPixelId = pixelId || config.analytics.tiktokPixelId;
        if (!currentPixelId || currentPixelId === 'TEST_TIKTOK_PIXEL_ID') {
            if (config.analytics.debugLogging) {
                console.warn('[TikTok Pixel] Operating in Sandbox / Test mode with pixel ID:', currentPixelId);
            }
        }

        /* Standard TikTok Pixel Base Code */
        /* eslint-disable */
        if (!window.ttq || Array.isArray(window.ttq)) {
            (function() {
                var w = window;
                var d = document;
                var i = "ttq";
                w[i] = w[i] || [];
                w[i].methods = [
                    "page", "track", "identify", "instances", "debug", "on", "off", "once", "ready", "alias", "group", "enableCookie", "disableCookie"
                ];
                w[i].setAndDefer = function(t, e) {
                    t[e] = function() {
                        if (typeof t.push === 'function') {
                            t.push([e].concat(Array.prototype.slice.call(arguments, 0)));
                        }
                    }
                };
                for (var o = 0; o < w[i].methods.length; o++) {
                    w[i].setAndDefer(w[i], w[i].methods[o]);
                }
                w[i].instance = function(t) {
                    for (var e = w[i]._i[t] || [], n = 0; n < w[i].methods.length; n++) {
                        w[i].setAndDefer(e, w[i].methods[n]);
                    }
                    return e;
                };
                w[i].load = function(e, n) {
                    var r = "https://analytics.tiktok.com/i18n/pixel/events.js";
                    var a = d.createElement("script");
                    a.type = "text/javascript";
                    a.async = !0;
                    a.src = r + "?sdkid=" + e + "&lib=" + i;
                    var s = d.getElementsByTagName("script")[0];
                    if (s && s.parentNode) s.parentNode.insertBefore(a, s);
                };
            })();
        }
        /* eslint-enable */

        if (window.ttq) {
            window.ttq.load(currentPixelId);
            if (advancedMatching && Object.keys(advancedMatching).length > 0) {
                window.ttq.identify(advancedMatching);
            }
            window.ttq.page();
            initialized = true;

            if (config.analytics.debugLogging) {
                console.log(`[TikTok Pixel] Initialized with ID: ${currentPixelId}`);
            }
        }
    }

    /**
     * Core wrapper to track TikTok standard event with deduplication event_id
     */
    function track(eventName, params = {}, eventId = null) {
        if (typeof window === 'undefined') return;
        if (!initialized) {
            init();
        }

        const options = {};
        if (eventId) {
            options.event_id = eventId;
        }

        // Attach test event code in dev/staging environments
        if (config.analytics.tiktokTestEventCode) {
            params.test_event_code = config.analytics.tiktokTestEventCode;
        }

        if (window.ttq) {
            if (options.event_id) {
                window.ttq.track(eventName, params, options);
            } else {
                window.ttq.track(eventName, params);
            }
            if (config.analytics.debugLogging) {
                console.log(`[TikTok Pixel] ttq.track('${eventName}', params, ${JSON.stringify(options)}):`, params);
            }
        }
    }

    /**
     * Client-side SHA-256 hash helper for TikTok Advanced Matching PII
     */
    async function hashSha256(value) {
        if (!value || typeof value !== 'string') return '';
        const trimmed = value.trim().toLowerCase();
        if (typeof window !== 'undefined' && window.crypto && window.crypto.subtle) {
            try {
                const buffer = new TextEncoder().encode(trimmed);
                const hashBuffer = await window.crypto.subtle.digest('SHA-256', buffer);
                const hashArray = Array.from(new Uint8Array(hashBuffer));
                return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
            } catch (e) {
                return trimmed;
            }
        }
        return trimmed;
    }

    /**
     * Identify customer for TikTok Advanced Matching with SHA-256 hashed PII
     */
    async function identify(userData = {}) {
        if (typeof window === 'undefined') return;
        if (!initialized) init();

        const payload = {};
        if (userData.email) {
            payload.email = await hashSha256(userData.email);
        }
        if (userData.phone || userData.phone_number) {
            let phone = (userData.phone || userData.phone_number).replace(/\D/g, '');
            if (phone.startsWith('0')) phone = '2' + phone;
            payload.phone_number = await hashSha256(phone);
        }
        if (userData.external_id) {
            payload.external_id = await hashSha256(userData.external_id);
        }

        if (window.ttq && Object.keys(payload).length > 0) {
            window.ttq.identify(payload);
            if (config.analytics.debugLogging) {
                console.log('[TikTok Pixel] ttq.identify() hashed payload:', payload);
            }
        }
    }

    return {
        init: init,
        track: track,
        identify: identify,
        hashSha256: hashSha256,
        isInitialized: () => initialized,
        getPixelId: () => currentPixelId
    };
}));
