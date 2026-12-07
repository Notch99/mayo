/**
 * ===============================================================
 * MAYO E-Commerce Environment Configuration (DEV SPACE & PROD)
 * Architect: AGENT 1 - Dev Space & Environment Architect
 * ===============================================================
 */

(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define([], factory);
    } else if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.MAYO_ENV = factory();
    }
}(typeof self !== 'undefined' ? self : this, function () {
    const hostname = (typeof window !== 'undefined' && window.location) ? window.location.hostname : 'localhost';
    const isLocal = hostname === 'localhost' || hostname === '127.0.0.1' || hostname.startsWith('192.168.');
    const isFirebasePreview = hostname.includes('--') || hostname.includes('preview');
    const isProduction = !isLocal && !isFirebasePreview && (hostname === 'mayo-eg.com' || hostname === 'www.mayo-eg.com' || hostname === 'mayo-7b4e2.web.app');

    const envName = isProduction ? 'production' : (isFirebasePreview ? 'staging' : 'development');

    // Default configuration (can be augmented by window.MAYO_CONFIG if injected at build or runtime)
    const customConfig = (typeof window !== 'undefined' && window.MAYO_CONFIG) || {};

    const config = {
        name: envName,
        isDev: !isProduction,
        isProd: isProduction,
        isLocal: isLocal,
        isStaging: isFirebasePreview,
        hostname: hostname,

        // -----------------------------------------------------------
        // Analytics Configuration
        // -----------------------------------------------------------
        analytics: {
            // Safe fallback IDs or from runtime window.MAYO_CONFIG
            metaPixelId: customConfig.metaPixelId || '1014028085086567',
            secondaryMetaPixelId: '1122339880588863',
            tiktokPixelId: customConfig.tiktokPixelId || 'DC02MMRC77U8M2UV6D8G',
            
            // In dev mode, test event codes can be set to route to Meta/TikTok Test Events tool
            metaTestEventCode: customConfig.metaTestEventCode || (!isProduction ? 'TEST_MAYO_DEV' : null),
            tiktokTestEventCode: customConfig.tiktokTestEventCode || (!isProduction ? 'TEST_MAYO_DEV' : null),

            // Server-side Endpoints
            metaCapiEndpoint: customConfig.metaCapiEndpoint || 'https://wzsozoejzzwlkwxfxsse.supabase.co/functions/v1/meta-capi',
            tiktokEventsEndpoint: customConfig.tiktokEventsEndpoint || 'https://wzsozoejzzwlkwxfxsse.supabase.co/functions/v1/tiktok-events',
            
            currency: 'EGP',
            debugLogging: !isProduction
        },

        // -----------------------------------------------------------
        // Virtual Try-On (iKawn Live Mirror) Configuration
        // -----------------------------------------------------------
        vto: {
            provider: 'ikawn-mirror',
            model: 'ikawn-live',
            // Server-side session/token proxy endpoint (Never expose raw VTO API key in frontend!)
            sessionEndpoint: customConfig.vtoSessionEndpoint || 'https://wzsozoejzzwlkwxfxsse.supabase.co/functions/v1/vto-session',
            enableLiveCamera: true,
            enablePhotoUpload: false,
            maxUploadSizeMb: 10,
            demoModeFallback: false
        },

        // -----------------------------------------------------------
        // Safe Order & Database Isolation
        // -----------------------------------------------------------
        database: {
            // In dev/staging, orders are tagged with isTestOrder: true to prevent polluting production metrics
            tagTestOrders: !isProduction
        }
    };

    if (!isProduction && typeof console !== 'undefined' && console.info) {
        console.info(`[MAYO DEV SPACE] Running in ${envName.toUpperCase()} mode on ${hostname}`);
    }

    return config;
}));
