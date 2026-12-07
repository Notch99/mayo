/**
 * ===============================================================
 * MAYO Unified Analytics & Dual-Pixel Conversion Tracker
 * Collaboration: AGENT 2 (Meta) & AGENT 3 (TikTok)
 * ===============================================================
 */

(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define(['../config/env', './meta-pixel', './tiktok-pixel'], factory);
    } else if (typeof module === 'object' && module.exports) {
        module.exports = factory(
            require('../config/env'),
            require('./meta-pixel'),
            require('./tiktok-pixel')
        );
    } else {
        root.MayoTracker = factory(
            root.MAYO_ENV,
            root.MayoMetaPixel,
            root.MayoTikTokPixel
        );
    }
}(typeof self !== 'undefined' ? self : this, function (env, metaPixel, tiktokPixel) {
    'use strict';

    const config = env || (typeof window !== 'undefined' && window.MAYO_ENV) || {
        analytics: {
            currency: 'EGP',
            debugLogging: true
        }
    };

    const currency = (config.analytics && config.analytics.currency) || 'EGP';

    /**
     * Generate unique deduplication event_id (shared between browser pixels and CAPI)
     */
    function generateEventId(prefix = 'evt') {
        const timestamp = Date.now();
        const random = Math.random().toString(36).substring(2, 9);
        return `mayo_${prefix}_${timestamp}_${random}`;
    }

    /**
     * Send event payload to server-side Conversions API / Events API proxy
     */
    async function dispatchServerCapi(payload) {
        if (typeof window === 'undefined' || !window.fetch) return;

        const endpoint = (config.analytics && config.analytics.metaCapiEndpoint) 
            || 'https://wzsozoejzzwlkwxfxsse.supabase.co/functions/v1/event-tracker';

        try {
            // Non-blocking fire and forget
            fetch(endpoint, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(payload),
                keepalive: true
            }).catch(err => {
                if (config.analytics && config.analytics.debugLogging) {
                    console.debug('[Server CAPI] Dispatch note (endpoint offline or dev):', err.message);
                }
            });
        } catch (e) {
            // Fail safely without affecting user interaction
        }
    }

    /**
     * Prevent duplicate Purchase / Lead events on page reloads or back-button clicks
     */
    function hasEventFired(key) {
        if (typeof window === 'undefined' || !window.sessionStorage) return false;
        return window.sessionStorage.getItem(`mayo_tracked_${key}`) === 'true';
    }

    function markEventFired(key) {
        if (typeof window === 'undefined' || !window.sessionStorage) return;
        try {
            window.sessionStorage.setItem(`mayo_tracked_${key}`, 'true');
        } catch (e) {}
    }

    /**
     * Format product items into standard Meta & TikTok format
     */
    function formatItems(items = []) {
        if (!Array.isArray(items)) {
            items = [items];
        }

        return items.map(item => {
            if (!item) return {};
            return {
                id: item.id || item.productId || 'MAYO-ITEM',
                name: item.name || item.title || 'MAYO Streetwear',
                category: item.category || 'Apparel / Streetwear',
                price: parseFloat(item.price || item.currentPrice || 0),
                quantity: parseInt(item.quantity || 1, 10),
                size: item.size || null
            };
        });
    }

    // ===============================================================
    // PUBLIC TRACKER API (10 STANDARD E-COMMERCE EVENTS)
    // ===============================================================

    /**
     * 1. PageView: Fired automatically on page load
     */
    function trackPageView(pageTitle = document.title, pageUrl = window.location.href) {
        const eventId = generateEventId('pv');

        if (metaPixel) {
            metaPixel.track('PageView', {
                page_title: pageTitle,
                page_url: pageUrl
            }, eventId);
        }

        if (tiktokPixel) {
            // TikTok standard base code handles initial page, track explicit ViewContent for landing if needed
            tiktokPixel.track('PageView', {
                page_title: pageTitle,
                page_url: pageUrl
            }, eventId);
        }

        if (config.analytics && config.analytics.debugLogging) {
            console.log(`[MayoTracker] PageView tracked -> ${pageTitle}`);
        }

        return eventId;
    }

    /**
     * 2. ViewContent: Fired when viewing a single product details page
     */
    function trackViewContent(product) {
        if (!product) return;
        const eventId = generateEventId('vc');
        const price = parseFloat(product.price || product.currentPrice || 0);
        const productId = String(product.id || 'MAYO-PROD');
        const productName = product.name || product.title || 'MAYO Garment';

        // Meta ViewContent
        if (metaPixel) {
            metaPixel.track('ViewContent', {
                content_ids: [productId],
                content_name: productName,
                content_type: 'product',
                content_category: product.category || 'Apparel',
                value: price,
                currency: currency
            }, eventId);
        }

        // TikTok ViewContent
        if (tiktokPixel) {
            tiktokPixel.track('ViewContent', {
                contents: [{
                    content_id: productId,
                    content_type: 'product',
                    content_name: productName,
                    content_category: product.category || 'apparel',
                    price: price,
                    num_items: 1,
                    brand: 'MAYO'
                }],
                value: price,
                currency: currency
            }, eventId);
        }

        // Dispatch Server CAPI
        dispatchServerCapi({
            event_name: 'ViewContent',
            event_id: eventId,
            event_time: Math.floor(Date.now() / 1000),
            custom_data: {
                content_ids: [productId],
                content_name: productName,
                value: price,
                currency: currency
            }
        });

        return eventId;
    }

    /**
     * 3. Search: Fired when searching in the collection
     */
    function trackSearch(query, resultsCount = 0) {
        if (!query) return;
        const eventId = generateEventId('srch');

        // Meta Search
        if (metaPixel) {
            metaPixel.track('Search', {
                search_string: query,
                content_category: 'Apparel',
                value: 0,
                currency: currency
            }, eventId);
        }

        // TikTok Search
        if (tiktokPixel) {
            tiktokPixel.track('Search', {
                contents: [{
                    content_id: 'MAYO_SEARCH',
                    content_type: 'product_group',
                    content_name: query
                }],
                value: 0,
                currency: currency,
                search_string: query
            }, eventId);
        }

        return eventId;
    }

    /**
     * 4. AddToCart: Fired when user clicks "Add to Cart"
     */
    function trackAddToCart(product, selectedSize = null, quantity = 1) {
        if (!product) return;
        const eventId = generateEventId('atc');
        const price = parseFloat(product.price || 0);
        const productId = String(product.id || 'MAYO-PROD');
        const productName = product.name || 'MAYO Garment';
        const totalValue = price * (quantity || 1);

        // Meta AddToCart
        if (metaPixel) {
            metaPixel.track('AddToCart', {
                content_ids: [productId],
                content_name: productName,
                content_type: 'product',
                value: totalValue,
                currency: currency,
                contents: [{
                    id: productId,
                    quantity: quantity,
                    item_price: price,
                    size: selectedSize
                }]
            }, eventId);
        }

        // TikTok AddToCart
        if (tiktokPixel) {
            tiktokPixel.track('AddToCart', {
                contents: [{
                    content_id: productId,
                    content_type: 'product',
                    content_name: productName
                }],
                value: totalValue,
                currency: currency
            }, eventId);
        }

        // Server CAPI
        dispatchServerCapi({
            event_name: 'AddToCart',
            event_id: eventId,
            event_time: Math.floor(Date.now() / 1000),
            custom_data: {
                content_ids: [productId],
                content_name: productName,
                value: totalValue,
                currency: currency
            }
        });

        return eventId;
    }

    /**
     * 5. AddToWishlist: Fired when saving/favoriting a product
     */
    function trackAddToWishlist(product) {
        if (!product) return;
        const eventId = generateEventId('atw');
        const price = parseFloat(product.price || 0);
        const productId = String(product.id || 'MAYO-PROD');

        if (metaPixel) {
            metaPixel.track('AddToWishlist', {
                content_ids: [productId],
                content_name: product.name,
                content_type: 'product',
                value: price,
                currency: currency
            }, eventId);
        }

        if (tiktokPixel) {
            tiktokPixel.track('AddToWishlist', {
                contents: [{
                    content_id: productId,
                    content_type: 'product',
                    content_name: product.name
                }],
                value: price,
                currency: currency
            }, eventId);
        }

        return eventId;
    }

    /**
     * 6. InitiateCheckout: Fired when user opens checkout / clicks Proceed to Checkout
     */
    function trackInitiateCheckout(cartItems = [], totalValue = 0) {
        const eventId = generateEventId('ic');
        const items = formatItems(cartItems);
        const contentIds = items.map(i => i.id);
        const numItems = items.reduce((acc, i) => acc + i.quantity, 0);

        // Meta InitiateCheckout
        if (metaPixel) {
            metaPixel.track('InitiateCheckout', {
                content_ids: contentIds,
                content_type: 'product',
                num_items: numItems,
                value: parseFloat(totalValue || 0),
                currency: currency,
                contents: items.map(i => ({
                    id: i.id,
                    quantity: i.quantity,
                    item_price: i.price
                }))
            }, eventId);
        }

        // TikTok InitiateCheckout
        if (tiktokPixel) {
            tiktokPixel.track('InitiateCheckout', {
                contents: items.map(i => ({
                    content_id: i.id,
                    content_name: i.name,
                    quantity: i.quantity,
                    price: i.price
                })),
                content_type: 'product',
                value: parseFloat(totalValue || 0),
                currency: currency
            }, eventId);
        }

        // Server CAPI
        dispatchServerCapi({
            event_name: 'InitiateCheckout',
            event_id: eventId,
            event_time: Math.floor(Date.now() / 1000),
            custom_data: {
                content_ids: contentIds,
                num_items: numItems,
                value: parseFloat(totalValue || 0),
                currency: currency
            }
        });

        return eventId;
    }

    /**
     * 7. AddPaymentInfo: Fired when selecting a payment method in checkout
     */
    function trackAddPaymentInfo(paymentMethod = 'Cash on Delivery', totalValue = 0) {
        const eventId = generateEventId('api');

        if (metaPixel) {
            metaPixel.track('AddPaymentInfo', {
                value: parseFloat(totalValue || 0),
                currency: currency,
                payment_method: paymentMethod
            }, eventId);
        }

        if (tiktokPixel) {
            tiktokPixel.track('AddPaymentInfo', {
                contents: [{
                    content_id: 'MAYO_CHECKOUT',
                    content_type: 'product',
                    content_name: paymentMethod
                }],
                value: parseFloat(totalValue || 0),
                currency: currency
            }, eventId);
        }

        return eventId;
    }

    /**
     * 8. Purchase (Meta) / CompletePayment & PlaceAnOrder (TikTok)
     * CRITICAL: Idempotent! Only fires ONCE per orderId. Prevents reload duplicate conversions!
     */
    function trackPurchase(orderId, orderData = {}) {
        if (!orderId) return null;

        // Idempotency check: don't double track on page reload
        if (hasEventFired(`purchase_${orderId}`)) {
            if (config.analytics && config.analytics.debugLogging) {
                console.warn(`[MayoTracker] Purchase for order ${orderId} already tracked. Skipping duplicate.`);
            }
            return null;
        }

        const eventId = `mayo_pur_${orderId}`;
        const items = formatItems(orderData.items || []);
        const contentIds = items.map(i => i.id);
        const total = parseFloat(orderData.total || 0);

        // 1. Meta Purchase
        if (metaPixel) {
            metaPixel.track('Purchase', {
                content_ids: contentIds,
                content_type: 'product',
                value: total,
                currency: currency,
                num_items: items.reduce((acc, i) => acc + i.quantity, 0),
                order_id: orderId,
                contents: items.map(i => ({
                    id: i.id,
                    quantity: i.quantity,
                    item_price: i.price
                }))
            }, eventId);
        }

        // 2. TikTok Advanced Matching (Client-Side SHA-256) & Purchase Tracking
        if (tiktokPixel) {
            if (typeof tiktokPixel.identify === 'function') {
                tiktokPixel.identify({
                    phone: orderData.customerPhone || orderData.phone,
                    email: orderData.customerEmail || orderData.email,
                    external_id: orderId
                });
            }

            const ttContents = items.map(i => ({
                content_id: i.id,
                content_type: 'product',
                content_name: i.name
            }));

            // Track Official TikTok Standard Purchase Event
            tiktokPixel.track('Purchase', {
                contents: ttContents,
                value: total,
                currency: currency
            }, eventId);

            // Also Track PlaceAnOrder & CompletePayment
            tiktokPixel.track('PlaceAnOrder', {
                contents: ttContents,
                value: total,
                currency: currency
            }, `${eventId}_place`);

            tiktokPixel.track('CompletePayment', {
                contents: ttContents,
                value: total,
                currency: currency
            }, `${eventId}_cp`);
        }

        // 3. Dispatch Server Conversions API (Deduplicated with exact same eventId)
        dispatchServerCapi({
            event_name: 'Purchase',
            event_id: eventId,
            event_time: Math.floor(Date.now() / 1000),
            user_data: {
                phone: orderData.customerPhone || null,
                firstName: orderData.customerName ? orderData.customerName.split(' ')[0] : null,
                lastName: orderData.customerName ? orderData.customerName.split(' ').slice(1).join(' ') : null,
                governorate: orderData.governorate || null,
                city: orderData.city || null
            },
            custom_data: {
                order_id: orderId,
                content_ids: contentIds,
                value: total,
                currency: currency,
                promo_code: orderData.promoCode || null
            }
        });

        // Mark as fired in session storage
        markEventFired(`purchase_${orderId}`);

        return eventId;
    }

    /**
     * 9. Lead (Meta) / SubmitForm (TikTok) for Free Product Reservations
     */
    function trackLead(reservationNumber, orderData = {}) {
        if (!reservationNumber) return null;

        if (hasEventFired(`lead_${reservationNumber}`)) {
            return null;
        }

        const eventId = `mayo_lead_${reservationNumber}`;
        const total = parseFloat(orderData.total || orderData.estimatedItemTotal || 0);

        if (metaPixel) {
            metaPixel.track('Lead', {
                content_name: 'Product Reservation',
                content_category: 'Pre-Order / Reservation',
                value: total,
                currency: currency,
                lead_id: reservationNumber
            }, eventId);
        }

        if (tiktokPixel) {
            if (typeof tiktokPixel.identify === 'function') {
                tiktokPixel.identify({
                    phone: orderData.customerPhone || orderData.phone,
                    email: orderData.customerEmail || orderData.email,
                    external_id: reservationNumber
                });
            }

            tiktokPixel.track('CompleteRegistration', {
                contents: [{
                    content_id: reservationNumber,
                    content_type: 'product',
                    content_name: 'Product Reservation'
                }],
                value: total,
                currency: currency
            }, eventId);

            tiktokPixel.track('SubmitForm', {
                content_name: 'Product Reservation',
                value: total,
                currency: currency
            }, `${eventId}_sf`);
        }

        dispatchServerCapi({
            event_name: 'Lead',
            event_id: eventId,
            event_time: Math.floor(Date.now() / 1000),
            user_data: {
                phone: orderData.customerPhone || null,
                name: orderData.customerName || null
            },
            custom_data: {
                reservation_number: reservationNumber,
                value: total,
                currency: currency
            }
        });

        markEventFired(`lead_${reservationNumber}`);

        return eventId;
    }

    /**
     * 10. Contact: Fired when clicking social/WhatsApp links
     */
    function trackContact(channel = 'WhatsApp', destination = '') {
        const eventId = generateEventId('contact');

        if (metaPixel) {
            metaPixel.track('Contact', {
                contact_channel: channel,
                destination: destination
            }, eventId);
        }

        if (tiktokPixel) {
            tiktokPixel.track('Contact', {
                channel: channel
            }, eventId);
        }

        return eventId;
    }

    // Auto-initialize base PageView on load if in browser
    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
        if (document.readyState === 'complete' || document.readyState === 'interactive') {
            trackPageView();
        } else if (typeof window.addEventListener === 'function') {
            window.addEventListener('DOMContentLoaded', () => trackPageView());
        }
    }

    return {
        // Core Methods
        init: (options = {}) => {
            if (metaPixel) metaPixel.init(options.metaPixelId, options.advancedMatching);
            if (tiktokPixel) tiktokPixel.init(options.tiktokPixelId, options.advancedMatching);
        },
        generateEventId: generateEventId,
        hasEventFired: hasEventFired,

        // 10 Standard Events
        trackPageView: trackPageView,
        trackViewContent: trackViewContent,
        trackSearch: trackSearch,
        trackAddToCart: trackAddToCart,
        trackAddToWishlist: trackAddToWishlist,
        trackInitiateCheckout: trackInitiateCheckout,
        trackAddPaymentInfo: trackAddPaymentInfo,
        trackPurchase: trackPurchase,
        trackLead: trackLead,
        trackContact: trackContact
    };
}));
