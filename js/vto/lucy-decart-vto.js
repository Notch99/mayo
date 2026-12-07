/**
 * ===============================================================
 * MAYO IKAWN LIVE MIRROR VIRTUAL TRY-ON STUDIO
 * ===============================================================
 */

(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define(['../config/env', '../analytics/tracker'], factory);
    } else if (typeof module === 'object' && module.exports) {
        module.exports = factory(require('../config/env'), require('../analytics/tracker'));
    } else {
        root.MayoVTO = factory(root.MAYO_ENV, root.MayoTracker);
    }
}(typeof self !== 'undefined' ? self : this, function (env, tracker) {
    'use strict';

    const config = env || (typeof window !== 'undefined' && window.MAYO_ENV) || {
        vto: {
            sessionEndpoint: 'https://wzsozoejzzwlkwxfxsse.supabase.co/functions/v1/vto-session',
            enableLiveCamera: true
        }
    };

    let activeModal = null;
    let currentStream = null;
    let currentFacingMode = 'user'; // 'user' | 'environment'
    let currentProduct = null;
    let selectedSize = 'L';
    let liveAnimFrameId = null;
    let isLiveActive = false;
    let ikawnLiveSession = null;
    let ikawnAbortController = null;
    let sessionTimerInterval = null;
    let cachedMirrorSdkPromise = null;
    const cachedGarmentBlobs = new Map();
    const cachedGarmentPromises = new Map();
    const DEFAULT_GARMENT_URL = 'https://mayo-eg.com/images/ek-stasis-hanger.jpg';
    const SESSION_DURATION_SECONDS = 20;

    function getMirrorSdk() {
        if (!cachedMirrorSdkPromise) {
            cachedMirrorSdkPromise = import('https://api.ikawn.com/sdk/mirror.js').then(mod => {
                if (mod && typeof mod.prepareMirrorRuntime === 'function') {
                    try { mod.prepareMirrorRuntime(); } catch (_) {}
                }
                return mod;
            });
        }
        return cachedMirrorSdkPromise;
    }

    async function fetchWithTimeout(url, timeoutMs) {
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
        try {
            const res = await fetch(url, { mode: 'cors', signal: controller ? controller.signal : undefined });
            if (!res.ok) throw new Error('Image fetch failed');
            return res;
        } finally {
            if (timer) clearTimeout(timer);
        }
    }

    async function getOptimizedGarmentBlob(url) {
        const targetUrl = (url && String(url).trim()) ? String(url).trim() : DEFAULT_GARMENT_URL;
        if (cachedGarmentBlobs.has(targetUrl)) {
            return cachedGarmentBlobs.get(targetUrl);
        }
        if (cachedGarmentPromises.has(targetUrl)) {
            return cachedGarmentPromises.get(targetUrl);
        }

        const promise = (async () => {
            let res;
            try {
                res = await fetchWithTimeout(targetUrl, 12000);
            } catch (_) {
                res = await fetchWithTimeout(DEFAULT_GARMENT_URL, 10000);
            }
            let blob = await res.blob();
            // Always normalize & downscale to <= 320px JPEG on white backdrop so iKawn SDK
            // re-encoding stays ~15-20KB and never stalls concurrent /queue & /heartbeat calls
            try {
                if (typeof createImageBitmap === 'function') {
                    const bmp = await createImageBitmap(blob);
                    const maxSide = 320;
                    const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
                    const c = document.createElement('canvas');
                    c.width = Math.max(1, Math.round(bmp.width * scale));
                    c.height = Math.max(1, Math.round(bmp.height * scale));
                    const ctx = c.getContext('2d');
                    ctx.fillStyle = '#ffffff';
                    ctx.fillRect(0, 0, c.width, c.height);
                    ctx.drawImage(bmp, 0, 0, c.width, c.height);
                    bmp.close();
                    blob = await new Promise(resolve => c.toBlob(resolve, 'image/jpeg', 0.65)) || blob;
                }
            } catch (_) {}
            if (!blob.type || !blob.type.startsWith('image/')) {
                blob = new Blob([blob], { type: 'image/jpeg' });
            }
            cachedGarmentBlobs.set(targetUrl, blob);
            return blob;
        })();

        cachedGarmentPromises.set(targetUrl, promise);
        try {
            return await promise;
        } finally {
            cachedGarmentPromises.delete(targetUrl);
        }
    }

    /**
     * Build and inject the modal DOM structure
     */
    function injectModalDOM() {
        if (document.getElementById('mayoVtoModal')) return;

        const modalHtml = `
        <div id="mayoVtoModal" class="vto-modal-overlay" role="dialog" aria-modal="true" aria-labelledby="vtoModalTitle">
            <div class="vto-modal-window vto-studio-v2">
                <!-- Header -->
                <div class="vto-modal-header">
                    <div class="vto-brand-badge">
                        <span class="vto-brand-title" id="vtoModalTitle">MAYO Virtual Studio</span>
                        <span class="vto-powered-tag">iKawn Live Mirror</span>
                    </div>
                    <button type="button" class="vto-close-btn" id="vtoCloseBtn" aria-label="Close Studio">&times;</button>
                </div>

                <!-- Body -->
                <div class="vto-modal-body">
                    <!-- Left: Viewport Pane -->
                    <div class="vto-viewport-pane">
                        <div class="vto-canvas-container" id="vtoCanvasContainer">
                            <!-- Local Camera Video (Stream Source & Preview) -->
                            <video id="vtoVideoFeed" class="vto-video-feed" autoplay playsinline webkit-playsinline muted style="display: none; width: 100%; height: 100%; object-fit: cover;"></video>

                            <!-- Real-Time Live Mirror Output Stream (iKawn WebRTC) -->
                            <video id="vtoLiveMirrorVideo" class="vto-video-feed" autoplay playsinline webkit-playsinline muted style="display: none; width: 100%; height: 100%; object-fit: cover;"></video>

                            <!-- Local Camera Preview Canvas fallback -->
                            <canvas id="vtoLiveCanvas" class="vto-live-canvas" style="display: none;"></canvas>

                            <!-- Live Mirror Status Indicator -->
                            <div class="vto-live-indicator" id="vtoLiveIndicator" style="display: none;">
                                <span class="vto-live-dot"></span>
                                <span>CONNECTING LIVE MIRROR...</span>
                            </div>

                            <!-- 20-Second Countdown Timer HUD -->
                            <div class="vto-timer-badge" id="vtoTimerBadge">
                                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                                <span id="vtoTimerText">0:20</span>
                            </div>

                            <!-- 20s Session Ended Overlay -->
                            <div class="vto-session-ended-overlay" id="vtoSessionEndedOverlay">
                                <div class="vto-ended-title">20s Live Session Complete</div>
                                <div class="vto-ended-sub">انتهت جلسة البث المباشر (20 ثانية). يمكنك إعادة التجربة أو إضافة المقاس للسلة الآن.</div>
                                <button type="button" class="vto-restart-btn" id="vtoRestartBtn">
                                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg>
                                    Restart 20s Session
                                </button>
                            </div>

                            <!-- Camera Error / Placeholder State -->
                            <div id="vtoPlaceholderState" style="text-align: center; padding: 2rem; color: #888; display: none;">
                                <svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="margin-bottom: 1rem; opacity: 0.6;">
                                    <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path>
                                    <circle cx="12" cy="13" r="4"></circle>
                                </svg>
                                <p style="font-family: 'Outfit', sans-serif; font-size: 0.95rem; margin: 0; color: #fdfcf5;">Starting Live Camera...</p>
                            </div>

                            <!-- Framing Guide Overlay -->
                            <div class="vto-frame-guide" id="vtoFrameGuide" style="display: none;">
                                <span class="vto-frame-hint">Stand in center with upper body visible</span>
                                <span class="vto-frame-hint">iKawn Live Mirror AI</span>
                            </div>
                        </div>

                        <!-- Viewport Controls -->
                        <div class="vto-viewport-controls">
                            <button type="button" class="vto-icon-btn" id="vtoSwitchCamBtn">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 10c0-4.418-3.582-8-8-8s-8 3.582-8 8c0 1.954.702 3.743 1.869 5.131L4 17h6v-6l-2.072 2.072A5.96 5.96 0 0 1 6 10c0-3.314 2.686-6 6-6s6 2.686 6 6c0 1.657-.672 3.156-1.757 4.243l1.414 1.414A7.963 7.963 0 0 0 20 10z"/></svg>
                                Switch Camera
                            </button>
                            <button type="button" class="vto-icon-btn" id="vtoReconnectBtn">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg>
                                Reconnect Live
                            </button>
                            <button type="button" class="vto-icon-btn" id="vtoExpandCamBtn" aria-label="Maximize Camera">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>
                                <span>Full Screen</span>
                            </button>
                        </div>
                    </div>

                    <!-- Right: Controls & Actions Pane -->
                    <div class="vto-controls-pane">
                        <div>
                            <!-- Product Summary Card -->
                            <div class="vto-product-summary" id="vtoProductSummary">
                                <img src="" alt="Garment" class="vto-garment-thumb" id="vtoGarmentThumb">
                                <div class="vto-garment-info">
                                    <span class="vto-stock-pill">● Live Real-Time Fit</span>
                                    <h4 id="vtoGarmentTitle">MAYO Product</h4>
                                    <p id="vtoGarmentPrice">0.00 EGP</p>
                                </div>
                            </div>

                            <!-- Size Selector -->
                            <div class="vto-size-selector">
                                <span class="vto-section-label">Select Fit Size</span>
                                <div class="vto-size-grid" id="vtoSizeGrid">
                                    <button type="button" class="vto-size-chip" data-size="S">S</button>
                                    <button type="button" class="vto-size-chip" data-size="M">M</button>
                                    <button type="button" class="vto-size-chip selected" data-size="L">L</button>
                                    <button type="button" class="vto-size-chip" data-size="XL">XL</button>
                                    <button type="button" class="vto-size-chip" data-size="XXL">XXL</button>
                                </div>
                            </div>
                        </div>

                        <div>
                            <button type="button" class="btn-vto-action" id="vtoAddToCartBtn">
                                <span>Add To Cart (<span id="vtoSelectedSizeBadge">L</span>)</span>
                            </button>

                            <div class="vto-privacy-notice">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="flex-shrink: 0; margin-top: 2px;"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
                                <span>Private & Secure: Live camera stream is processed in real time and never recorded or stored.</span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
        `;

        document.body.insertAdjacentHTML('beforeend', modalHtml);
        activeModal = document.getElementById('mayoVtoModal');
        bindModalEvents();
    }

    /**
     * Bind all internal modal events
     */
    function bindModalEvents() {
        if (!activeModal) return;

        const closeBtn = document.getElementById('vtoCloseBtn');
        const switchCamBtn = document.getElementById('vtoSwitchCamBtn');
        const reconnectBtn = document.getElementById('vtoReconnectBtn');
        const expandCamBtn = document.getElementById('vtoExpandCamBtn');
        const restartBtn = document.getElementById('vtoRestartBtn');
        const sizeOptions = document.querySelectorAll('.vto-size-chip');
        const addToCartBtn = document.getElementById('vtoAddToCartBtn');

        if (expandCamBtn) {
            expandCamBtn.addEventListener('click', () => {
                const win = activeModal.querySelector('.vto-modal-window');
                if (!win) return;
                const isExpanded = win.classList.toggle('vto-camera-expanded');
                activeModal.classList.toggle('vto-is-expanded', isExpanded);
                const label = expandCamBtn.querySelector('span');
                if (label) label.textContent = isExpanded ? 'Exit Full Screen' : 'Full Screen';
            });
        }

        closeBtn.addEventListener('click', closeModal);
        activeModal.addEventListener('click', (e) => {
            if (e.target === activeModal) closeModal();
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && activeModal.classList.contains('active')) {
                closeModal();
            }
        });

        switchCamBtn.addEventListener('click', () => {
            currentFacingMode = currentFacingMode === 'user' ? 'environment' : 'user';
            startCamera();
        });

        reconnectBtn.addEventListener('click', () => {
            startCamera();
        });

        if (restartBtn) {
            restartBtn.addEventListener('click', () => {
                startCamera();
            });
        }

        sizeOptions.forEach(btn => {
            btn.addEventListener('click', () => {
                sizeOptions.forEach(b => b.classList.remove('selected'));
                btn.classList.add('selected');
                selectedSize = btn.dataset.size;
                const badge = document.getElementById('vtoSelectedSizeBadge');
                if (badge) badge.textContent = selectedSize;
            });
        });

        addToCartBtn.addEventListener('click', () => {
            if (currentProduct && typeof window.addToCart === 'function') {
                window.addToCart(currentProduct.id, selectedSize);
                closeModal();
            } else {
                closeModal();
            }
        });
    }

    /**
     * Start WebRTC camera stream and connect to iKawn Live Mirror
     */
    async function startCamera() {
        stopCamera();

        const video = document.getElementById('vtoVideoFeed');
        const canvas = document.getElementById('vtoLiveCanvas');
        const placeholder = document.getElementById('vtoPlaceholderState');
        const frameGuide = document.getElementById('vtoFrameGuide');
        const liveIndicator = document.getElementById('vtoLiveIndicator');
        const endedOverlay = document.getElementById('vtoSessionEndedOverlay');

        if (endedOverlay) endedOverlay.classList.remove('active');
        if (placeholder) placeholder.style.display = 'none';
        if (frameGuide) frameGuide.style.display = 'flex';

        try {
            if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
                throw new Error('Camera API is not supported in this browser.');
            }

            let stream = null;
            try {
                stream = await navigator.mediaDevices.getUserMedia({
                    video: {
                        facingMode: currentFacingMode,
                        width: { ideal: 640 },
                        height: { ideal: 480 }
                    },
                    audio: false
                });
            } catch (_) {
                try {
                    stream = await navigator.mediaDevices.getUserMedia({
                        video: { facingMode: currentFacingMode },
                        audio: false
                    });
                } catch (_2) {
                    stream = await navigator.mediaDevices.getUserMedia({
                        video: true,
                        audio: false
                    });
                }
            }

            currentStream = stream;
            if (video) {
                video.muted = true;
                video.setAttribute('playsinline', '');
                video.setAttribute('webkit-playsinline', '');
                video.srcObject = currentStream;
                video.classList.toggle('vto-video-mirrored', currentFacingMode === 'user');
                video.style.display = 'block';
                await video.play().catch(() => {});
            }

            if (canvas) canvas.style.display = 'none';
            if (liveIndicator) liveIndicator.style.display = 'flex';

            isLiveActive = true;
            startIkawnLiveMirror(currentStream);
        } catch (err) {
            console.error('[VTO Camera] Access error:', err);
            if (canvas) canvas.style.display = 'none';
            if (liveIndicator) liveIndicator.style.display = 'none';
            if (frameGuide) frameGuide.style.display = 'none';
            if (placeholder) {
                placeholder.style.display = 'block';
                placeholder.innerHTML = `
                    <p style="color: #ff6b6b; font-family: 'Outfit', sans-serif; font-size: 1rem; margin-bottom: 0.5rem;">الكاميرا مغلقة أو لم يتم السماح بالإذن</p>
                    <p style="font-size: 0.85rem; opacity: 0.7;">يرجى تفعيل صلاحية الكاميرا (Camera Permission) من شريط العنوان في المتصفح ثم الضغط على Reconnect Live.</p>
                `;
            }
        }
    }

    /**
     * Render clean mirrored local camera preview while iKawn connects
     */
    function runLivePreviewLoop() {
        if (!isLiveActive) return;

        const video = document.getElementById('vtoVideoFeed');
        const canvas = document.getElementById('vtoLiveCanvas');
        if (!video || !canvas || video.readyState < 2) {
            liveAnimFrameId = requestAnimationFrame(runLivePreviewLoop);
            return;
        }

        if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
            canvas.width = video.videoWidth || 640;
            canvas.height = video.videoHeight || 480;
        }

        const ctx = canvas.getContext('2d');
        const cw = canvas.width;
        const ch = canvas.height;

        ctx.save();
        if (currentFacingMode === 'user') {
            ctx.translate(cw, 0);
            ctx.scale(-1, 1);
        }
        ctx.drawImage(video, 0, 0, cw, ch);
        ctx.restore();

        liveAnimFrameId = requestAnimationFrame(runLivePreviewLoop);
    }

    /**
     * Connect live webcam stream to iKawn Mirror WebRTC Real-Time Try-On
     */
    async function startIkawnLiveMirror(stream) {
        if (!stream || !isLiveActive) return;

        const liveIndicator = document.getElementById('vtoLiveIndicator');
        const indicatorText = liveIndicator ? liveIndicator.querySelector('span:last-child') : null;
        const setIndicator = (text) => {
            if (indicatorText) indicatorText.textContent = text;
        };
        let hasRemoteStream = false;

        try {
            if (ikawnAbortController) {
                try { ikawnAbortController.abort(); } catch (_) {}
            }
            ikawnAbortController = new AbortController();

            setIndicator('CONNECTING LIVE MIRROR...');

            const endpoint = (config.vto && config.vto.sessionEndpoint)
                || 'https://wzsozoejzzwlkwxfxsse.supabase.co/functions/v1/vto-session';

            let garmentUrl = (currentProduct && currentProduct.images && currentProduct.images[0])
                || (currentProduct && currentProduct.image)
                || 'https://mayo-eg.com/images/ek-stasis-hanger.jpg';
            if (garmentUrl && !garmentUrl.startsWith('http')) {
                garmentUrl = 'https://mayo-eg.com/' + garmentUrl.replace(/^\/+/, '');
            }

            const [{ createMirrorClient }, garmentBlob] = await Promise.all([
                getMirrorSdk(),
                getOptimizedGarmentBlob(garmentUrl)
            ]);

            if (!isLiveActive) return;

            const mirrorClient = createMirrorClient({
                sessionProvider: async ({ capability, queue, resolution }) => {
                    const res = await fetch(endpoint, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            capability: capability || 'tryon',
                            queue: queue !== false,
                            resolution
                        })
                    });
                    const data = await res.json();
                    if (!res.ok || data.success === false || !data.session_token) {
                        throw new Error(data.error || 'Unable to start iKawn live session');
                    }
                    return data;
                },
                onStage: ({ stage }) => {
                    if (!isLiveActive) return;
                    if (stage === 'creating_session') {
                        setIndicator('CREATING SESSION...');
                    } else if (stage === 'queued') {
                        setIndicator('IN QUEUE (WAITING)...');
                    } else if (stage === 'starting_stream' || stage === 'connecting_stream' || stage === 'transport_ready' || stage === 'input_ready') {
                        if (!hasRemoteStream) setIndicator('STARTING LIVE AI...');
                    } else if (stage === 'uploading_reference' || stage === 'applying_prompt' || stage === 'waiting_for_frames' || stage === 'reference_accepted' || stage === 'prompt_accepted') {
                        if (!hasRemoteStream) setIndicator('DRESSING LIVE...');
                    } else if (stage === 'output_connected') {
                        hasRemoteStream = true;
                        setIndicator('IKAWN LIVE TRY-ON');
                    }
                },
                onQueue: ({ position }) => {
                    if (isLiveActive && position != null) {
                        setIndicator(`QUEUE #${position}...`);
                    }
                },
                onError: (err) => {
                    console.warn('[iKawn Mirror] Stream error:', err);
                }
            });

            const live = await mirrorClient.connect(stream, {
                capability: 'tryon',
                referenceImage: garmentBlob,
                prompt: 'Keep the person, face, and background unchanged, only replace their upper-body clothing with the exact outfit from the reference image.',
                signal: ikawnAbortController.signal,
                onRemoteStream: (remoteStream) => {
                    if (!isLiveActive) return;
                    hasRemoteStream = true;
                    const mirrorVideo = document.getElementById('vtoLiveMirrorVideo');
                    const localVideo = document.getElementById('vtoVideoFeed');
                    const canvas = document.getElementById('vtoLiveCanvas');
                    const guide = document.getElementById('vtoFrameGuide');
                    if (mirrorVideo) {
                        mirrorVideo.muted = true;
                        mirrorVideo.setAttribute('playsinline', '');
                        mirrorVideo.setAttribute('webkit-playsinline', '');
                        mirrorVideo.srcObject = remoteStream;
                        mirrorVideo.style.display = 'block';
                        mirrorVideo.play().catch(() => {});
                    }
                    if (localVideo) localVideo.style.display = 'none';
                    if (canvas) canvas.style.display = 'none';
                    if (guide) guide.style.display = 'none';
                    setIndicator('IKAWN LIVE TRY-ON');
                    startSessionTimer();

                    if (tracker && typeof tracker.generateEventId === 'function') {
                        if (window.MayoMetaPixel) {
                            window.MayoMetaPixel.trackCustom('VirtualTryOn_LiveMirror', {
                                product_id: currentProduct ? currentProduct.id : 'unknown',
                                size: selectedSize
                            });
                        }
                    }
                }
            });

            if (!isLiveActive) {
                try { await live.disconnect(); } catch (_) {}
                return;
            }
            ikawnLiveSession = live;
        } catch (err) {
            if (err && err.name === 'AbortError') return;
            console.error('[iKawn Mirror] Error:', err);
            stopSessionTimer();
            const mirrorVideo = document.getElementById('vtoLiveMirrorVideo');
            const localVideo = document.getElementById('vtoVideoFeed');
            if (mirrorVideo) {
                mirrorVideo.srcObject = null;
                mirrorVideo.style.display = 'none';
            }
            if (localVideo && currentStream) {
                localVideo.style.display = 'block';
                localVideo.play().catch(() => {});
            }
            const msg = (err && err.message) ? String(err.message).slice(0, 40) : 'UNAVAILABLE';
            setIndicator(`ERROR: ${msg.toUpperCase()}`);
        }
    }

    /**
     * 20-Second Live Session Countdown Timer
     */
    function startSessionTimer() {
        stopSessionTimer();

        let remaining = SESSION_DURATION_SECONDS;
        const badge = document.getElementById('vtoTimerBadge');
        const text = document.getElementById('vtoTimerText');

        const renderTimer = () => {
            if (!badge || !text) return;
            const secs = remaining < 10 ? `0${remaining}` : `${remaining}`;
            text.textContent = `0:${secs}`;
            badge.classList.remove('is-warning', 'is-danger');
            if (remaining <= 5) {
                badge.classList.add('is-danger');
            } else if (remaining <= 8) {
                badge.classList.add('is-warning');
            }
        };

        if (badge) {
            badge.style.display = 'flex';
            renderTimer();
        }

        sessionTimerInterval = setInterval(() => {
            remaining--;
            renderTimer();
            if (remaining <= 0) {
                stopCamera();
                const endedOverlay = document.getElementById('vtoSessionEndedOverlay');
                if (endedOverlay) endedOverlay.classList.add('active');
            }
        }, 1000);
    }

    function stopSessionTimer() {
        if (sessionTimerInterval) {
            clearInterval(sessionTimerInterval);
            sessionTimerInterval = null;
        }
        const badge = document.getElementById('vtoTimerBadge');
        if (badge) {
            badge.style.display = 'none';
            badge.classList.remove('is-warning', 'is-danger');
        }
    }

    /**
     * Stop WebRTC camera stream & disconnect iKawn session
     */
    function stopCamera() {
        stopSessionTimer();
        isLiveActive = false;
        if (ikawnAbortController) {
            try { ikawnAbortController.abort(); } catch (_) {}
            ikawnAbortController = null;
        }
        if (ikawnLiveSession) {
            const sessionToClose = ikawnLiveSession;
            ikawnLiveSession = null;
            try { sessionToClose.disconnect().catch(() => {}); } catch (_) {}
        }
        const mirrorVideo = document.getElementById('vtoLiveMirrorVideo');
        if (mirrorVideo) {
            mirrorVideo.srcObject = null;
            mirrorVideo.style.display = 'none';
        }
        if (liveAnimFrameId) {
            cancelAnimationFrame(liveAnimFrameId);
            liveAnimFrameId = null;
        }
        if (currentStream) {
            currentStream.getTracks().forEach(track => track.stop());
            currentStream = null;
        }
        const video = document.getElementById('vtoVideoFeed');
        if (video) {
            video.srcObject = null;
            video.style.display = 'none';
        }
        const canvas = document.getElementById('vtoLiveCanvas');
        if (canvas) canvas.style.display = 'none';
        const liveIndicator = document.getElementById('vtoLiveIndicator');
        if (liveIndicator) liveIndicator.style.display = 'none';
        const guide = document.getElementById('vtoFrameGuide');
        if (guide) guide.style.display = 'none';
    }

    /**
     * Inject Floating Action Button (FAB) ONLY on product pages
     */
    function injectFloatingButton() {
        if (typeof document === 'undefined') return;

        const isProductPage = (typeof window !== 'undefined' && window.location.pathname.includes('product')) || !!document.getElementById('singleProductContainer');
        const existingFab = document.getElementById('mayoFloatingVto');

        if (!isProductPage) {
            if (existingFab) existingFab.remove();
            return;
        }

        if (existingFab) return;

        const fab = document.createElement('div');
        fab.id = 'mayoFloatingVto';
        fab.className = 'mayo-floating-vto';
        fab.innerHTML = `
            <button type="button" class="floating-vto-btn" id="fabVtoBtn" aria-label="Open Virtual Try-On Studio">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path>
                    <circle cx="12" cy="13" r="4"></circle>
                </svg>
                <span class="floating-vto-text">Virtual Try-On</span>
                <span class="floating-vto-badge">AI</span>
            </button>
        `;
        document.body.appendChild(fab);

        const btn = document.getElementById('fabVtoBtn');
        if (btn) {
            const warm = () => {
                const p = window.currentSingleProduct || (window.allProducts && window.allProducts[0]) || null;
                const rawUrl = (p && p.images && p.images[0]) || (p && p.image) || DEFAULT_GARMENT_URL;
                const resolved = rawUrl.startsWith('http') ? rawUrl : 'https://mayo-eg.com/' + rawUrl.replace(/^\/+/, '');
                getMirrorSdk().catch(() => {});
                getOptimizedGarmentBlob(resolved).catch(() => {});
            };
            btn.addEventListener('pointerenter', warm, { once: true });
            btn.addEventListener('touchstart', warm, { once: true, passive: true });
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                openModal(window.currentSingleProduct || (window.allProducts && window.allProducts[0]) || null);
            });
        }
    }

    /**
     * Open Studio Modal and immediately launch iKawn Live Mirror
     */
    function openModal(product) {
        const defaultHangerImg = 'https://mayo-eg.com/images/ek-stasis-hanger.jpg';

        if (!product) {
            product = (typeof window !== 'undefined' && window.currentSingleProduct)
                || (typeof window !== 'undefined' && window.allProducts && window.allProducts.length > 0 ? window.allProducts[0] : null)
                || {
                    id: 'V5cPJaaXFlYsvVstz9kd',
                    name: 'EK STASIS RAVAND',
                    price: 699.99,
                    images: [defaultHangerImg],
                    image: defaultHangerImg
                };
        }

        injectModalDOM();
        currentProduct = product;

        if (product) {
            const thumb = document.getElementById('vtoGarmentThumb');
            const title = document.getElementById('vtoGarmentTitle');
            const price = document.getElementById('vtoGarmentPrice');

            const img = (product.images && product.images[0]) || product.image || defaultHangerImg;
            if (thumb) thumb.src = img;
            if (title) title.textContent = product.name || 'MAYO Streetwear';
            if (price) price.textContent = `${product.price ? product.price.toFixed(2) : 0} EGP`;
        }

        activeModal.classList.add('active');
        document.body.style.overflow = 'hidden';

        startCamera();
    }

    /**
     * Close Studio Modal
     */
    function closeModal() {
        if (!activeModal) return;
        stopCamera();
        const win = activeModal.querySelector('.vto-modal-window');
        if (win) win.classList.remove('vto-camera-expanded');
        activeModal.classList.remove('vto-is-expanded');
        const expandLabel = document.querySelector('#vtoExpandCamBtn span');
        if (expandLabel) expandLabel.textContent = 'Full Screen';
        activeModal.classList.remove('active');
        document.body.style.overflow = '';
    }

    /**
     * Automatically bind "Try It On" button into product details page
     */
    function attachVtoButton(container, product) {
        if (!container || container.querySelector('.btn-vto-launch')) return;

        const vtoBtn = document.createElement('button');
        vtoBtn.type = 'button';
        vtoBtn.className = 'btn-vto-launch gsap-details-item';
        vtoBtn.setAttribute('data-vto-product', product.id || '');
        vtoBtn.innerHTML = `
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path>
                <circle cx="12" cy="13" r="4"></circle>
            </svg>
            <span>Try It On (قياس افتراضي مباشر)</span>
        `;

        const warmProductVto = () => {
            const rawUrl = (product && product.images && product.images[0]) || (product && product.image) || DEFAULT_GARMENT_URL;
            const resolved = rawUrl.startsWith('http') ? rawUrl : 'https://mayo-eg.com/' + rawUrl.replace(/^\/+/, '');
            getMirrorSdk().catch(() => {});
            getOptimizedGarmentBlob(resolved).catch(() => {});
        };
        vtoBtn.addEventListener('pointerenter', warmProductVto, { once: true });
        vtoBtn.addEventListener('touchstart', warmProductVto, { once: true, passive: true });
        vtoBtn.addEventListener('click', (e) => {
            e.preventDefault();
            openModal(product);
        });

        const addBtn = container.querySelector('#singleAddToCartBtn') || container.querySelector('.btn-primary');
        if (addBtn && addBtn.parentNode) {
            addBtn.parentNode.insertBefore(vtoBtn, addBtn.nextSibling);
        } else {
            container.appendChild(vtoBtn);
        }
    }

    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
        const initGlobalVTO = () => {
            injectFloatingButton();
            const isProdPage = window.location.pathname.includes('product') || !!document.getElementById('singleProductContainer');
            if (isProdPage) {
                setTimeout(() => { getMirrorSdk().catch(() => {}); }, 1200);
            }
            document.addEventListener('click', (e) => {
                const target = e.target.closest('#navVtoBtn, .nav-vto-pill');
                if (target) {
                    e.preventDefault();
                    openModal(window.currentSingleProduct || (window.allProducts && window.allProducts[0]) || null);
                }
            });
        };

        if (document.readyState === 'complete' || document.readyState === 'interactive') {
            initGlobalVTO();
        } else if (typeof window.addEventListener === 'function') {
            window.addEventListener('DOMContentLoaded', initGlobalVTO);
        }
    }

    return {
        openModal: openModal,
        closeModal: closeModal,
        attachVtoButton: attachVtoButton,
        switchMode: startCamera
    };
}));
