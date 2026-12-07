import { db } from './firebase-config.js';
import { collection, getDocs, query, orderBy, doc, getDoc, addDoc, updateDoc, where, increment } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { uploadToSupabase } from './supabase-storage.js';

function showToast(message, type = 'error') {
    let container = document.querySelector('.toast-container');
    if (!container) {
        container = document.createElement('div');
        container.className = 'toast-container';
        document.body.appendChild(container);
    }

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    
    const icon = type === 'success' 
        ? '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>'
        : '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>';
    
    toast.innerHTML = `${icon} <span>${message}</span>`;
    container.appendChild(toast);

    setTimeout(() => {
        toast.classList.add('show');
    }, 10);

    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => {
            toast.remove();
        }, 400);
    }, 3000);
}

function getEffectiveProductType(product) {
    if (!product || product.productType !== 'reservation') return 'checkout';
    if (product.releaseDate) {
        const releaseTime = new Date(product.releaseDate).getTime();
        if (!isNaN(releaseTime) && Date.now() >= releaseTime) {
            return 'checkout';
        }
    }
    return 'reservation';
}

document.addEventListener('DOMContentLoaded', async () => {
    // ----------------------------------------------------
    // Dark Mode Logic
    // ----------------------------------------------------
    const currentTheme = localStorage.getItem('theme');
    if (currentTheme) {
        document.documentElement.setAttribute('data-theme', currentTheme);
    }
    
    const moonIcon = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>`;
    const sunIcon = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>`;
    
    const themeBtn = document.createElement('button');
    themeBtn.className = 'theme-toggle-btn';
    themeBtn.innerHTML = currentTheme === 'dark' ? sunIcon : moonIcon;
    themeBtn.style.cssText = `
        position: fixed;
        bottom: 30px;
        left: 30px;
        background: transparent;
        color: var(--color-text);
        border: none;
        width: 45px;
        height: 45px;
        cursor: pointer;
        z-index: 1000;
        display: flex;
        align-items: center;
        justify-content: center;
        transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
        opacity: 0.6;
    `;
    themeBtn.onmouseover = () => { themeBtn.style.transform = 'scale(1.1) rotate(15deg)'; themeBtn.style.opacity = '1'; };
    themeBtn.onmouseout = () => { themeBtn.style.transform = 'scale(1) rotate(0deg)'; themeBtn.style.opacity = '0.6'; };
    
    themeBtn.addEventListener('click', () => {
        let theme = document.documentElement.getAttribute('data-theme');
        if (theme === 'dark') {
            document.documentElement.removeAttribute('data-theme');
            localStorage.setItem('theme', 'light');
            themeBtn.innerHTML = moonIcon;
        } else {
            document.documentElement.setAttribute('data-theme', 'dark');
            localStorage.setItem('theme', 'dark');
            themeBtn.innerHTML = sunIcon;
        }
    });
    document.body.appendChild(themeBtn);

    const navbar = document.querySelector('.navbar');

    // Sticky Navbar logic
    window.addEventListener('scroll', () => {
        if (window.scrollY > 50) {
            navbar.classList.add('scrolled');
        } else {
            navbar.classList.remove('scrolled');
        }
    });

    // ----------------------------------------------------
    // 1. Initial GSAP Setup
    // ----------------------------------------------------
    if (typeof gsap !== 'undefined' && typeof ScrollTrigger !== 'undefined') {
        gsap.registerPlugin(ScrollTrigger);

        // Hero zoom-in
        if(document.querySelector('.zoom-in')) {
            gsap.fromTo('.zoom-in', 
                { scale: 0.9, opacity: 0, y: 30 },
                { scale: 1, opacity: 1, y: 0, duration: 1.5, ease: "power4.out" }
            );
        }

        // Slide from left (titles, etc)
        gsap.utils.toArray('.slide-in-left').forEach(el => {
            gsap.fromTo(el,
                { x: -50, opacity: 0 },
                {
                    x: 0, opacity: 1, duration: 1, ease: "power3.out",
                    scrollTrigger: { trigger: el, start: "top 85%" }
                }
            );
        });

        // Slide from right
        gsap.utils.toArray('.slide-in-right').forEach(el => {
            gsap.fromTo(el,
                { x: 50, opacity: 0 },
                {
                    x: 0, opacity: 1, duration: 1, ease: "power3.out",
                    scrollTrigger: { trigger: el, start: "top 85%" }
                }
            );
        });
        
        // General fade-in up
        gsap.utils.toArray('.fade-in-up').forEach(el => {
            gsap.fromTo(el,
                { y: 40, opacity: 0 },
                {
                    y: 0, opacity: 1, duration: 1, ease: "power3.out",
                    scrollTrigger: { trigger: el, start: "top 90%" }
                }
            );
        });
    }

    // ----------------------------------------------------
    // 2. Fetch & Render Products (Homepage & Collection)
    // ----------------------------------------------------
    const productGrid = document.getElementById('publicProductGrid');
    let allProducts = [];

    if (productGrid) {
        const isHomepage = productGrid.getAttribute('data-homepage') === 'true';
        const limit = parseInt(productGrid.getAttribute('data-limit'));

        try {
            const q = query(collection(db, "products"), orderBy("createdAt", "desc"));
            const querySnapshot = await getDocs(q);
            
            if (querySnapshot.empty) {
                productGrid.innerHTML = '<div style="grid-column: 1 / -1; text-align: center; opacity: 0.5; padding: 2rem;">No products available right now. Check back later!</div>';
            } else {
                querySnapshot.forEach((doc) => {
                    allProducts.push({ id: doc.id, ...doc.data() });
                });
                
                if (limit && !isNaN(limit)) {
                    renderProducts(allProducts.slice(0, limit));
                } else {
                    renderProducts(allProducts);
                }
            }
        } catch (error) {
            console.error("Error fetching products: ", error);
            productGrid.innerHTML = '<div style="grid-column: 1 / -1; text-align: center; color: red; padding: 2rem;">Error loading products.</div>';
        }
    }

    function renderProducts(products) {
        window.allProducts = products;
        productGrid.innerHTML = '';
        if (products.length === 0) {
            productGrid.innerHTML = '<div style="grid-column: 1 / -1; text-align: center; opacity: 0.5;">No products in this category.</div>';
            return;
        }

        products.forEach((data, index) => {
            const card = document.createElement('div');
            card.className = 'product-card';
            // We removed .fade-in-up from here so we can control GSAP manually
            
            let imageStyle = '';
            let secondaryImageHtml = '';
            
            const primaryImg = (data.images && data.images.length > 0 && data.images[0])
                ? data.images[0]
                : (data.image || (data.sizeImages && Object.values(data.sizeImages)[0]) || '');

            if (primaryImg) {
                imageStyle = `background-image: url('${primaryImg}');`;
            }
            if (data.images && data.images.length > 1) {
                secondaryImageHtml = `<div class="product-image-secondary" style="background-image: url('${data.images[1]}');"></div>`;
            } else if (data.sizeImages && Object.values(data.sizeImages).length > 1) {
                secondaryImageHtml = `<div class="product-image-secondary" style="background-image: url('${Object.values(data.sizeImages)[1]}');"></div>`;
            }
            let overlayHtml = '';
            let totalStock = 0;
            if (data.stock !== undefined) {
                if (typeof data.stock === 'object') {
                    totalStock = Object.values(data.stock).reduce((a, b) => a + b, 0);
                } else {
                    totalStock = data.stock;
                }
            }
            const isCardReservation = (getEffectiveProductType(data) === 'reservation');
            if (isCardReservation) {
                let badgeText = 'RESERVATION';
                if (data.releaseDate) {
                    const dropDate = new Date(data.releaseDate);
                    if (!isNaN(dropDate.getTime()) && dropDate.getTime() > Date.now()) {
                        const dateShort = dropDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
                        badgeText = `RESERVATION • DROPS ${dateShort.toUpperCase()}`;
                    }
                }
                overlayHtml = `<div style="position: absolute; top: 1rem; right: 1rem; background: #000; color: white; border: 1px solid rgba(255,255,255,0.4); padding: 0.3rem 0.8rem; font-size: 0.72rem; font-weight: bold; letter-spacing: 0.5px; border-radius: 4px; z-index: 10;">${badgeText}</div>`;
            } else if (data.stock !== undefined && totalStock <= 0) {
                overlayHtml = `<div style="position: absolute; top: 1rem; right: 1rem; background: #d32f2f; color: white; padding: 0.3rem 0.8rem; font-size: 0.8rem; font-weight: bold; border-radius: 4px; z-index: 10;">SOLD OUT</div>`;
            }

            const hasDiscount = Boolean(data.originalPrice && data.originalPrice > data.price);
            const discountPercent = hasDiscount ? Math.round(((data.originalPrice - data.price) / data.originalPrice) * 100) : 0;
            const discountBadgeHtml = hasDiscount
                ? `<div style="position: absolute; top: 1rem; left: 1rem; background: var(--color-text); color: var(--color-bg); padding: 0.25rem 0.6rem; font-size: 0.72rem; font-weight: 700; letter-spacing: 0.5px; border-radius: 4px; z-index: 10;">-${discountPercent}%</div>`
                : '';

            const priceHtml = hasDiscount
                ? `<p class="price" style="display: flex; align-items: center; justify-content: center; gap: 0.5rem; margin-bottom: 0.5rem;">
                     <span style="text-decoration: line-through; opacity: 0.45; font-size: 0.85em;">${data.originalPrice.toFixed(2)} EGP</span>
                     <span style="font-weight: 600; opacity: 1;">${data.price.toFixed(2)} EGP</span>
                   </p>`
                : `<p class="price">${data.price.toFixed(2)} EGP</p>`;

            card.innerHTML = `
                <div class="product-image" style="${imageStyle}">
                    ${secondaryImageHtml}
                    ${discountBadgeHtml}
                    ${overlayHtml}
                </div>
                <div class="product-info">
                    <h3>${data.name}</h3>
                    ${priceHtml}
                </div>
            `;
            
            // Navigate to Product Details Page!
            card.addEventListener('click', () => {
                window.location.href = `product.html?id=${data.id}`;
            });
            
            productGrid.appendChild(card);
        });

        // Apply GSAP Stagger Animation to the newly added cards
        if (typeof gsap !== 'undefined') {
            gsap.fromTo(productGrid.querySelectorAll('.product-card'),
                { y: 50, opacity: 0 },
                {
                    y: 0, opacity: 1, duration: 0.8, stagger: 0.1, ease: "power2.out",
                    scrollTrigger: { trigger: productGrid, start: "top 85%" }
                }
            );
        }
        
        // Mobile Hover Support (Image Swap on Scroll)
        if (window.matchMedia("(hover: none)").matches) {
            const observer = new IntersectionObserver((entries) => {
                entries.forEach(entry => {
                    if (entry.isIntersecting) {
                        entry.target.classList.add('hover-active');
                    } else {
                        entry.target.classList.remove('hover-active');
                    }
                });
            }, { threshold: 0.7 }); // Triggers when 70% of the card is visible
            
            productGrid.querySelectorAll('.product-card').forEach(card => {
                observer.observe(card);
            });
        }
    }

    // ----------------------------------------------------
    // 3. Single Product Page Logic (product.html)
    // ----------------------------------------------------
    const singleProductContainer = document.getElementById('singleProductContainer');
    if (singleProductContainer) {
        const urlParams = new URLSearchParams(window.location.search);
        const productId = urlParams.get('id');

        if (!productId) {
            singleProductContainer.innerHTML = '<div style="text-align: center; padding: 5rem;">Product not found. <a href="collection.html">Go back</a></div>';
        } else {
            fetchSingleProduct(productId);
        }
    }

    async function fetchSingleProduct(id) {
        try {
            const docRef = doc(db, "products", id);
            const docSnap = await getDoc(docRef);

            if (docSnap.exists()) {
                const product = { id: docSnap.id, ...docSnap.data() };
                renderSingleProduct(product);
            } else {
                singleProductContainer.innerHTML = '<div style="text-align: center; padding: 5rem;">Product not found. <a href="collection.html">Go back</a></div>';
            }
        } catch (error) {
            console.error("Error fetching product:", error);
            singleProductContainer.innerHTML = '<div style="text-align: center; padding: 5rem; color: red;">Error loading product.</div>';
        }
    }

    function renderSingleProduct(product) {
        if (window.MayoTracker && typeof window.MayoTracker.trackViewContent === 'function') {
            window.MayoTracker.trackViewContent(product);
        }

        const fallbackPlaceholder = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 600 700' fill='%23111'%3E%3Crect width='600' height='700' fill='%23181818'/%3E%3Ctext x='50%25' y='50%25' dominant-baseline='middle' text-anchor='middle' fill='%23555' font-family='sans-serif' font-size='20'%3EMAYO%3C/text%3E%3C/svg%3E";

        let images = (product.images && product.images.length > 0 && product.images.some(u => u))
            ? product.images.filter(u => u)
            : (product.sizeImages && Object.values(product.sizeImages).length > 0
                ? Object.values(product.sizeImages)
                : [product.image || fallbackPlaceholder]);

        // Always prioritize the official high-speed local hanger image for virtual try-on
        if (images && images.length > 0) {
            images[0] = "https://mayo-eg.com/images/ek-stasis-hanger.jpg";
        }

        // Dynamically update Schema.org Product LD+JSON for Decart Anywear AI Widget
        const primaryGarmentImg = images[0] || product.image || '';
        try {
            let schemaEl = document.getElementById('productSchema');
            if (!schemaEl) {
                schemaEl = document.createElement('script');
                schemaEl.id = 'productSchema';
                schemaEl.type = 'application/ld+json';
                document.head.appendChild(schemaEl);
            }
            const schemaData = {
                "@context": "https://schema.org/",
                "@type": "Product",
                "name": product.name || "MAYO Luxury Streetwear",
                "image": [primaryGarmentImg],
                "description": product.description || "MAYO Premium Apparel",
                "brand": { "@type": "Brand", "name": "MAYO" },
                "offers": {
                    "@type": "Offer",
                    "priceCurrency": "EGP",
                    "price": String(product.price || 0),
                    "availability": "https://schema.org/InStock"
                }
            };
            schemaEl.textContent = JSON.stringify(schemaData);

            let ogImg = document.querySelector('meta[property="og:image"]');
            if (ogImg && primaryGarmentImg) {
                ogImg.setAttribute('content', primaryGarmentImg);
            }
        } catch (_) {}
        
        let carouselHtml = `
            <div style="position: relative; width: 100%; padding-bottom: 120%; border-radius: 8px; overflow: hidden; background-color: transparent;" class="gsap-main-img">
                <img id="mainProductImg" src="${images[0]}" style="position: absolute; top: 0; left: 0; width: 100%; height: 100%; object-fit: cover; transition: opacity 0.3s ease;">
                ${images.length > 1 ? `
                    <button id="prevImgBtn" style="position: absolute; left: 10px; top: 50%; transform: translateY(-50%); background: rgba(255,255,255,0.7); border: none; width: 40px; height: 40px; border-radius: 50%; cursor: pointer; display: flex; align-items: center; justify-content: center; backdrop-filter: blur(4px); transition: all 0.2s;">
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"></polyline></svg>
                    </button>
                    <button id="nextImgBtn" style="position: absolute; right: 10px; top: 50%; transform: translateY(-50%); background: rgba(255,255,255,0.7); border: none; width: 40px; height: 40px; border-radius: 50%; cursor: pointer; display: flex; align-items: center; justify-content: center; backdrop-filter: blur(4px); transition: all 0.2s;">
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>
                    </button>
                    <div style="position: absolute; bottom: 15px; left: 50%; transform: translateX(-50%); display: flex; gap: 8px;">
                        ${images.map((_, i) => `<div class="img-dot" style="width: 8px; height: 8px; border-radius: 50%; background: ${i === 0 ? '#1a1a1a' : 'rgba(0,0,0,0.2)'}; transition: 0.3s;"></div>`).join('')}
                    </div>
                ` : ''}
            </div>
        `;

        const chartDiagramUrl = product.sizeChart || 'images/mayo-size-chart.jpg';
        const sizeChartHtml = `
            <div class="mayo-size-guide-container gsap-details-item" id="mayoSizeGuideContainer">
                <div class="mayo-sg-header">
                    <div class="mayo-sg-title">
                        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                            <rect x="3" y="10" width="18" height="4" rx="1"/><path d="M7 10v4"/><path d="M11 10v4"/><path d="M15 10v4"/>
                        </svg>
                        <span>Size Guide & Fit Finder</span>
                    </div>
                    <span class="mayo-sg-badge">Oversized Fit</span>
                </div>

                <!-- Tabs -->
                <div class="mayo-sg-tabs" role="tablist">
                    <button type="button" class="mayo-sg-tab-btn active" data-tab="fit-calc">
                        <span>🎯</span> احسب مقاسك (Fit Finder)
                    </button>
                    <button type="button" class="mayo-sg-tab-btn" data-tab="measurements">
                        <span>📐</span> جدول القياسات (Specs Table)
                    </button>
                    <button type="button" class="mayo-sg-tab-btn" data-tab="diagram">
                        <span>🖼️</span> رسم القياسات (Diagram)
                    </button>
                </div>

                <!-- Tab 1: Fit Finder -->
                <div class="mayo-sg-pane active" id="paneFitCalc">
                    <div class="mayo-fit-form-grid">
                        <div class="mayo-fit-field">
                            <label for="mayoFitHeight">
                                <span>الطول (Height)</span>
                                <span style="opacity: 0.6; font-size: 0.75rem;">140 - 210 cm</span>
                            </label>
                            <div class="mayo-fit-input-box">
                                <input type="number" id="mayoFitHeight" placeholder="175" value="175" min="130" max="220" />
                                <span class="mayo-fit-unit-badge">cm</span>
                            </div>
                            <div class="mayo-fit-presets">
                                <button type="button" class="mayo-fit-preset-chip" data-set-height="165">165 cm</button>
                                <button type="button" class="mayo-fit-preset-chip" data-set-height="172">172 cm</button>
                                <button type="button" class="mayo-fit-preset-chip" data-set-height="178">178 cm</button>
                                <button type="button" class="mayo-fit-preset-chip" data-set-height="185">185 cm</button>
                            </div>
                        </div>

                        <div class="mayo-fit-field">
                            <label for="mayoFitWeight">
                                <span>الوزن (Weight)</span>
                                <span style="opacity: 0.6; font-size: 0.75rem;">45 - 140 kg</span>
                            </label>
                            <div class="mayo-fit-input-box">
                                <input type="number" id="mayoFitWeight" placeholder="72" value="72" min="35" max="160" />
                                <span class="mayo-fit-unit-badge">kg</span>
                            </div>
                            <div class="mayo-fit-presets">
                                <button type="button" class="mayo-fit-preset-chip" data-set-weight="60">60 kg</button>
                                <button type="button" class="mayo-fit-preset-chip" data-set-weight="70">70 kg</button>
                                <button type="button" class="mayo-fit-preset-chip" data-set-weight="80">80 kg</button>
                                <button type="button" class="mayo-fit-preset-chip" data-set-weight="92">92 kg</button>
                            </div>
                        </div>
                    </div>

                    <!-- Result Box -->
                    <div class="mayo-fit-result-card highlight" id="mayoFitResultCard">
                        <div class="mayo-fit-result-header">
                            <div class="mayo-fit-rec-badge-wrap">
                                <div class="mayo-fit-rec-letter" id="mayoRecLetter">L</div>
                                <div class="mayo-fit-rec-titles">
                                    <span class="mayo-fit-rec-subtitle">المقاس الأنسب لك | RECOMMENDED SIZE</span>
                                    <span class="mayo-fit-rec-title" id="mayoRecTitle">L — Large (أوفرسايز مثالي)</span>
                                </div>
                            </div>
                        </div>

                        <div class="mayo-fit-specs-grid">
                            <div class="mayo-fit-spec-item">
                                <span class="mayo-fit-spec-label">الطول (Length)</span>
                                <span class="mayo-fit-spec-val" id="mayoSpecLength">68 cm</span>
                            </div>
                            <div class="mayo-fit-spec-item">
                                <span class="mayo-fit-spec-label">الصدر (Chest)</span>
                                <span class="mayo-fit-spec-val" id="mayoSpecChest">118 cm</span>
                            </div>
                            <div class="mayo-fit-spec-item">
                                <span class="mayo-fit-spec-label">الكم (Sleeve)</span>
                                <span class="mayo-fit-spec-val" id="mayoSpecSleeve">56 cm</span>
                            </div>
                        </div>

                        <p class="mayo-fit-desc" id="mayoRecDesc">
                            بناءً على طولك ووزنك، مقاس L يمنحك قصة الـ Oversized المميزة لـ MAYO بأفضل مظهر متناسق ومريح.
                        </p>

                        <button type="button" class="mayo-fit-apply-btn" id="mayoApplyRecSizeBtn">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                                <polyline points="20 6 9 17 4 12"></polyline>
                            </svg>
                            <span id="mayoApplyRecSizeText">تحديد مقاس L الآن (Select Size L)</span>
                        </button>
                    </div>
                </div>

                <!-- Tab 2: Measurements Table -->
                <div class="mayo-sg-pane" id="paneMeasurements">
                    <div class="mayo-sg-table-wrap">
                        <table class="mayo-sg-table">
                            <thead>
                                <tr>
                                    <th>المقاس (Size)</th>
                                    <th>الطول (Length)</th>
                                    <th>الصدر (Chest)</th>
                                    <th>الكم (Sleeve)</th>
                                    <th>اختيار</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr data-size-row="M">
                                    <td><strong style="font-size: 1.05rem;">M</strong></td>
                                    <td>66 cm</td>
                                    <td>112 cm</td>
                                    <td>54 cm</td>
                                    <td><button type="button" class="mayo-sg-row-btn" data-pick-size="M">تحديد M</button></td>
                                </tr>
                                <tr data-size-row="L" class="highlighted">
                                    <td><strong style="font-size: 1.05rem;">L</strong></td>
                                    <td>68 cm</td>
                                    <td>118 cm</td>
                                    <td>56 cm</td>
                                    <td><button type="button" class="mayo-sg-row-btn active" data-pick-size="L">تحديد L</button></td>
                                </tr>
                                <tr data-size-row="XL">
                                    <td><strong style="font-size: 1.05rem;">XL</strong></td>
                                    <td>70 cm</td>
                                    <td>120 cm</td>
                                    <td>56 cm</td>
                                    <td><button type="button" class="mayo-sg-row-btn" data-pick-size="XL">تحديد XL</button></td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                    <p class="mayo-sg-note">
                        * القياسات بالسنتيمتر (cm) | نسبة التفاوت المسموحة 1-3 سم (Allow 1-3 cm variation) | قصة Sweatshirt Oversized
                    </p>
                </div>

                <!-- Tab 3: Diagram -->
                <div class="mayo-sg-pane" id="paneDiagram">
                    <div class="mayo-sg-diagram-wrap">
                        <img src="${chartDiagramUrl}" onerror="this.onerror=null;this.src='images/mayo-size-chart.jpg';" alt="MAYO Round Neck Sweatshirt Size Chart" class="mayo-sg-diagram-img" data-vton-pinned="true" data-decart-ignore="true" />
                        <div class="mayo-sg-diagram-caption">
                            <strong>طريقة أخذ القياسات:</strong><br/>
                            • <strong>الطول (Length):</strong> يتم القياس من أعلى نقطة في الكتف رأسياً حتى نهاية الحافة السفلية.<br/>
                            • <strong>محيط الصدر (Chest):</strong> يتم القياس أفقياً من أقصى اليمين تحت الإبط إلى أقصى اليسار.<br/>
                            • <strong>طول الكم (Sleeve):</strong> يتم القياس من بداية خياطة الكتف بطول الذراع حتى نهاية الإسورة.
                        </div>
                    </div>
                </div>
            </div>
        `;

        const isReservation = (getEffectiveProductType(product) === 'reservation');

        let dropCountdownHtml = '';
        let targetDropTime = 0;
        if (isReservation && product.releaseDate) {
            const dropDate = new Date(product.releaseDate);
            if (!isNaN(dropDate.getTime()) && dropDate.getTime() > Date.now()) {
                targetDropTime = dropDate.getTime();
                const formattedDrop = dropDate.toLocaleString('ar-EG', { dateStyle: 'full', timeStyle: 'short' });
                dropCountdownHtml = `
                    <div id="dropCountdownBox" style="background: rgba(128, 128, 128, 0.07); border: 1px solid var(--color-border); border-radius: 10px; padding: 1.25rem; margin: 1.5rem 0; text-align: center; color: var(--color-text);">
                        <div style="font-size: 0.75rem; text-transform: uppercase; letter-spacing: 1.5px; opacity: 0.8; margin-bottom: 0.4rem; font-weight: 500;">
                            ⏳ موعد الإتاحة للشراء المباشر (Drop Release)
                        </div>
                        <div style="font-weight: 700; font-size: 1.05rem; margin-bottom: 0.9rem; color: var(--color-text);">
                            📅 ${formattedDrop}
                        </div>
                        <div style="display: flex; justify-content: center; gap: 0.6rem; font-family: monospace; font-size: 1.15rem; font-weight: bold;" id="countdownBoxes">
                            <div style="background: var(--color-text); color: var(--color-bg); border: 1px solid var(--color-border); padding: 0.5rem 0.6rem; border-radius: 6px; min-width: 56px;">
                                <span id="cdDays" style="display: block; font-size: 1.25rem; font-weight: bold; color: var(--color-bg);">00</span>
                                <span style="font-size: 0.65rem; display: block; opacity: 0.75; font-family: var(--font-body); color: var(--color-bg);">أيام</span>
                            </div>
                            <div style="background: var(--color-text); color: var(--color-bg); border: 1px solid var(--color-border); padding: 0.5rem 0.6rem; border-radius: 6px; min-width: 56px;">
                                <span id="cdHours" style="display: block; font-size: 1.25rem; font-weight: bold; color: var(--color-bg);">00</span>
                                <span style="font-size: 0.65rem; display: block; opacity: 0.75; font-family: var(--font-body); color: var(--color-bg);">ساعات</span>
                            </div>
                            <div style="background: var(--color-text); color: var(--color-bg); border: 1px solid var(--color-border); padding: 0.5rem 0.6rem; border-radius: 6px; min-width: 56px;">
                                <span id="cdMins" style="display: block; font-size: 1.25rem; font-weight: bold; color: var(--color-bg);">00</span>
                                <span style="font-size: 0.65rem; display: block; opacity: 0.75; font-family: var(--font-body); color: var(--color-bg);">دقائق</span>
                            </div>
                            <div style="background: var(--color-text); color: var(--color-bg); border: 1px solid var(--color-border); padding: 0.5rem 0.6rem; border-radius: 6px; min-width: 56px;">
                                <span id="cdSecs" style="display: block; font-size: 1.25rem; font-weight: bold; color: var(--color-bg);">00</span>
                                <span style="font-size: 0.65rem; display: block; opacity: 0.75; font-family: var(--font-body); color: var(--color-bg);">ثواني</span>
                            </div>
                        </div>
                        <p style="font-size: 0.8rem; opacity: 0.75; margin-top: 0.85rem; margin-bottom: 0; color: var(--color-text);">يمكنك حجز القطعة مسبقاً مجاناً الآن، وسيكون الشراء الفوري متاحاً تلقائياً فور حلول الموعد.</p>
                    </div>
                `;
            }
        }

        let totalStock = 0;
        let isObjectStock = false;
        if (product.stock !== undefined) {
            if (typeof product.stock === 'object') {
                totalStock = Object.values(product.stock).reduce((a, b) => a + b, 0);
                isObjectStock = true;
            } else {
                totalStock = product.stock;
            }
        }
        
        // Reservation is NOT affected by stock!
        let singleSoldOut = !isReservation && (product.stock !== undefined && totalStock <= 0);

        let sizeBtnsHtml = '';
        const sizes = ['S', 'M', 'L', 'XL', 'XXL'];
        
        const renderSizeBtn = (size, isEnabled, disabledTitle = '') => {
            const hasCustomImg = Boolean(product.sizeImages && product.sizeImages[size]);
            const imgBadge = hasCustomImg ? `<span class="size-has-img" title="صورة مخصصة لهذا المقاس" style="display:inline-block; width:5px; height:5px; background: currentColor; border-radius: 50%; margin-left: 4px; vertical-align: middle; opacity: 0.7;"></span>` : '';
            if (isEnabled) {
                return `<button class="size-btn" data-size="${size}">${size}${imgBadge}</button>`;
            } else {
                return `<button class="size-btn disabled" data-size="${size}" disabled style="opacity: 0.25; cursor: not-allowed; text-decoration: line-through;" title="${disabledTitle}">${size}</button>`;
            }
        };

        if (isReservation) {
            // For reservation, only show/enable sizes allowed by admin
            const allowedResSizes = (Array.isArray(product.reservationSizes) && product.reservationSizes.length > 0)
                ? product.reservationSizes
                : sizes;
            sizeBtnsHtml = sizes.map(size => renderSizeBtn(size, allowedResSizes.includes(size), 'Unavailable for reservation')).join('');
        } else if (isObjectStock) {
            sizeBtnsHtml = sizes.map(size => {
                let s = product.stock[size] || 0;
                return renderSizeBtn(size, s > 0, 'Out of stock');
            }).join('');
        } else {
            // Fallback for old products without object stock
            sizeBtnsHtml = sizes.map(size => renderSizeBtn(size, true)).join('');
        }

        singleProductContainer.innerHTML = `
            <div style="display: flex; flex-wrap: wrap; max-width: 1200px; margin: 0 auto; width: 100%; gap: 4rem; padding: 0 5%;">
                <div style="flex: 1; min-width: 300px;">
                    ${carouselHtml}
                </div>
                
                <div style="flex: 1; min-width: 300px; padding-top: 2rem;">
                    <div style="position: sticky; top: 120px;">
                        <p style="text-transform: uppercase; letter-spacing: 2px; font-size: 0.8rem; opacity: 0.6; margin-bottom: 0.5rem;" class="gsap-details-item">${product.category || 'Apparel'}</p>
                        <h1 style="font-size: 3rem; font-family: var(--font-heading); margin-bottom: 1rem; line-height: 1.2;" class="gsap-details-item">${product.name}</h1>
                        ${isReservation 
                            ? `<div style="display: inline-block; background: #000; color: #fff; border: 1px solid rgba(255,255,255,0.4); padding: 0.35rem 0.9rem; font-size: 0.8rem; font-weight: bold; letter-spacing: 1.5px; border-radius: 4px; margin-bottom: 1rem;" class="gsap-details-item">PRE-ORDER / RESERVATION</div>` 
                            : (singleSoldOut ? `<div style="display: inline-block; background: #d32f2f; color: white; padding: 0.3rem 0.8rem; font-size: 0.8rem; font-weight: bold; border-radius: 4px; margin-bottom: 1rem;" class="gsap-details-item">SOLD OUT</div>` : '')}
                        ${Boolean(product.originalPrice && product.originalPrice > product.price)
                            ? `<div style="display: flex; align-items: baseline; gap: 0.8rem; flex-wrap: wrap; margin-bottom: 2rem;" class="gsap-details-item">
                                 <span style="font-size: 2.2rem; font-weight: 700; color: var(--color-text);">${product.price.toFixed(2)} EGP</span>
                                 <span style="font-size: 1.25rem; text-decoration: line-through; opacity: 0.45; font-weight: 400;">${product.originalPrice.toFixed(2)} EGP</span>
                                 <span style="background: var(--color-text); color: var(--color-bg); font-size: 0.75rem; font-weight: 700; padding: 0.3rem 0.75rem; border-radius: 4px; letter-spacing: 1px; text-transform: uppercase;">SAVE ${Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100)}%</span>
                               </div>`
                            : `<p style="font-size: 1.8rem; opacity: 0.9; margin-bottom: 2rem;" class="gsap-details-item">${product.price.toFixed(2)} EGP</p>`}
                        ${dropCountdownHtml}
                        
                        <div class="product-description-content gsap-details-item" style="line-height: 1.85; opacity: 0.85; font-size: 1.05rem; margin-bottom: 2rem; white-space: pre-line; word-break: break-word;">${product.description}</div>
                        
                        <div style="margin-bottom: 1.5rem;" class="gsap-details-item">
                            <label style="display: block; font-weight: 500; margin-bottom: 0.5rem;">Select Size</label>
                            <div id="sizeSelector" style="display: flex; gap: 0.5rem; flex-wrap: wrap;">
                                ${sizeBtnsHtml}
                            </div>
                        </div>

                        ${sizeChartHtml}
                        
                        ${isReservation
                            ? `<button id="singleAddToCartBtn" data-action="add-to-cart" data-add-to-cart="true" aria-label="Add to cart" class="btn btn-reserve gsap-details-item" style="margin-top: 2rem; padding: 1.2rem; font-size: 1.2rem; width: 100%; border-radius: 4px; background: #000 !important; color: #fff !important; border: 1px solid #fff !important; letter-spacing: 1px; font-weight: 600;">RESERVE NOW (حجز المنتج)</button>`
                            : (singleSoldOut 
                                ? `<button class="btn btn-primary gsap-details-item" style="margin-top: 2rem; padding: 1.2rem; font-size: 1.2rem; width: 100%; border-radius: 4px; opacity: 0.5; cursor: not-allowed;" disabled>SOLD OUT</button>`
                                : `<button id="singleAddToCartBtn" data-action="add-to-cart" data-add-to-cart="true" aria-label="Add to cart" class="btn btn-primary gsap-details-item" style="margin-top: 2rem; padding: 1.2rem; font-size: 1.2rem; width: 100%; border-radius: 4px;">ADD TO CART</button>`)}
                        
                        <button id="singleVtoBtn" type="button" class="btn-vto-launch gsap-details-item" style="margin-top: 0.85rem; width: 100%;">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                                <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path>
                                <circle cx="12" cy="13" r="4"></circle>
                            </svg>
                            <span>TRY IT ON (قياس افتراضي عبر الذكاء الاصطناعي)</span>
                        </button>
                        
                        <div class="product-policies gsap-details-item" style="margin-top: 3rem; border-top: 1px solid var(--color-border); padding-top: 1.5rem;">
                            <div class="policy-item" style="margin-bottom: 1rem;">
                                <h4 style="display: flex; align-items: center; gap: 0.5rem; font-size: 1.1rem; margin-bottom: 0.5rem;">
                                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="1" y="3" width="15" height="13"></rect><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"></polygon><circle cx="5.5" cy="18.5" r="2.5"></circle><circle cx="18.5" cy="18.5" r="2.5"></circle></svg>
                                    Shipping & Delivery
                                </h4>
                                <p style="font-size: 0.9rem; opacity: 0.7; line-height: 1.6; padding-left: 1.7rem;">Delivery takes 5-10 business days across Egypt.</p>
                            </div>
                            <div class="policy-item" style="margin-bottom: 1rem;">
                                <h4 style="display: flex; align-items: center; gap: 0.5rem; font-size: 1.1rem; margin-bottom: 0.5rem;">
                                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
                                    Inspection Allowed
                                </h4>
                                <p style="font-size: 0.9rem; opacity: 0.7; line-height: 1.6; padding-left: 1.7rem;">You are welcome to inspect your package while the courier is waiting before completing your payment.</p>
                            </div>
                            <div class="policy-item">
                                <h4 style="display: flex; align-items: center; gap: 0.5rem; font-size: 1.1rem; margin-bottom: 0.5rem;">
                                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="1 4 1 10 7 10"></polyline><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"></path></svg>
                                    Returns & Exchanges
                                </h4>
                                <p style="font-size: 0.9rem; opacity: 0.7; line-height: 1.6; padding-left: 1.7rem;">Exchanges are available within 14 days of delivery. Items must be unworn and in original condition.</p>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        `;

        if (window._currentDropInterval) {
            clearInterval(window._currentDropInterval);
            window._currentDropInterval = null;
        }

        if (targetDropTime > Date.now()) {
            const updateCd = () => {
                const diff = targetDropTime - Date.now();
                if (diff <= 0) {
                    clearInterval(window._currentDropInterval);
                    window._currentDropInterval = null;
                    renderSingleProduct({ ...product, productType: 'checkout', releaseDate: null });
                    showToast("المنتج أصبح متاحاً الآن للشراء الفوري!", "success");
                    return;
                }
                const days = Math.floor(diff / (1000 * 60 * 60 * 24));
                const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
                const mins = Math.floor((diff % (1000 * 60)) / (1000 * 60));
                const secs = Math.floor((diff % (1000 * 60)) / 1000);

                const dEl = document.getElementById('cdDays');
                const hEl = document.getElementById('cdHours');
                const mEl = document.getElementById('cdMins');
                const sEl = document.getElementById('cdSecs');
                if (dEl) dEl.textContent = String(days).padStart(2, '0');
                if (hEl) hEl.textContent = String(hours).padStart(2, '0');
                if (mEl) mEl.textContent = String(mins).padStart(2, '0');
                if (sEl) sEl.textContent = String(secs).padStart(2, '0');
            };
            updateCd();
            window._currentDropInterval = setInterval(updateCd, 1000);
        }

        let selectedSize = null;
        let currentImgIndex = 0;
        const mainImg = document.getElementById('mainProductImg');
        const prevBtn = document.getElementById('prevImgBtn');
        const nextBtn = document.getElementById('nextImgBtn');
        const dots = document.querySelectorAll('.img-dot');

        const updateCarouselImg = () => {
            if (!mainImg) return;
            mainImg.style.opacity = 0;
            setTimeout(() => {
                mainImg.src = images[currentImgIndex];
                mainImg.style.opacity = 1;
            }, 150);
            dots.forEach((dot, idx) => {
                dot.style.background = idx === currentImgIndex ? '#1a1a1a' : 'rgba(0,0,0,0.2)';
            });
        };

        document.querySelectorAll('.size-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                document.querySelectorAll('.size-btn').forEach(b => b.classList.remove('active'));
                const targetBtn = e.target.closest('.size-btn');
                if (!targetBtn) return;
                targetBtn.classList.add('active');
                selectedSize = targetBtn.getAttribute('data-size');

                // Synchronize with Size Guide table if present
                const guideRows = document.querySelectorAll('#paneMeasurements tr[data-size-row]');
                guideRows.forEach(row => {
                    const rowSize = row.getAttribute('data-size-row');
                    const rowBtn = row.querySelector('.mayo-sg-row-btn');
                    if (rowSize === selectedSize) {
                        row.classList.add('highlighted');
                        if (rowBtn) rowBtn.classList.add('active');
                    } else {
                        row.classList.remove('highlighted');
                        if (rowBtn) rowBtn.classList.remove('active');
                    }
                });

                // If this size has a specific custom image, switch the main display
                if (product.sizeImages && product.sizeImages[selectedSize]) {
                    const customSizeImg = product.sizeImages[selectedSize];
                    const foundIndex = images.indexOf(customSizeImg);
                    if (foundIndex !== -1) {
                        currentImgIndex = foundIndex;
                        updateCarouselImg();
                    } else if (mainImg) {
                        mainImg.style.opacity = 0;
                        setTimeout(() => {
                            mainImg.src = customSizeImg;
                            mainImg.style.opacity = 1;
                        }, 150);
                        dots.forEach(dot => { dot.style.background = 'rgba(0,0,0,0.2)'; });
                    }
                }
            });
        });

        // Initialize Interactive Size Guide & Fit Finder
        async function initMayoSizeGuide() {
            const container = document.getElementById('mayoSizeGuideContainer');
            if (!container) return;

            // Tab Navigation
            const tabs = container.querySelectorAll('.mayo-sg-tab-btn');
            const panes = {
                'fit-calc': document.getElementById('paneFitCalc'),
                'measurements': document.getElementById('paneMeasurements'),
                'diagram': document.getElementById('paneDiagram')
            };

            tabs.forEach(tab => {
                tab.addEventListener('click', () => {
                    tabs.forEach(t => t.classList.remove('active'));
                    tab.classList.add('active');
                    const target = tab.getAttribute('data-tab');
                    Object.keys(panes).forEach(k => {
                        if (panes[k]) {
                            if (k === target) panes[k].classList.add('active');
                            else panes[k].classList.remove('active');
                        }
                    });
                });
            });

            // Fit Finder Elements
            const heightInput = document.getElementById('mayoFitHeight');
            const weightInput = document.getElementById('mayoFitWeight');
            const applyBtn = document.getElementById('mayoApplyRecSizeBtn');
            const applyText = document.getElementById('mayoApplyRecSizeText');
            
            const recLetter = document.getElementById('mayoRecLetter');
            const recTitle = document.getElementById('mayoRecTitle');
            const specLen = document.getElementById('mayoSpecLength');
            const specChest = document.getElementById('mayoSpecChest');
            const specSleeve = document.getElementById('mayoSpecSleeve');
            const recDesc = document.getElementById('mayoRecDesc');

            let currentFitPref = 'oversized';
            let currentRecSize = 'L';

            let configLimits = {
                maxWeight: 105,
                minWeight: 42,
                maxHeight: 195,
                minHeight: 150,
                thresholdL: 177,
                thresholdXL: 183
            };

            const sizeSpecs = {
                'M': {
                    length: 66,
                    chest: 112,
                    sleeve: 54,
                    title: 'M — Medium (أوفرسايز مريح)',
                    desc: 'مقاس M يناسبك بشكل رائع بقصة أوفرسايز مريحة تمنحك إطلالة متناسقة وأنيقة دون مبالغة في الوسع.'
                },
                'L': {
                    length: 68,
                    chest: 118,
                    sleeve: 56,
                    title: 'L — Large (القصة القياسية للأوفرسايز)',
                    desc: 'مقاس L يمنحك قصة الـ Oversized المميزة لـ MAYO بأفضل مظهر عصري، مع أكتاف منسدلة وطول متوازن.'
                },
                'XL': {
                    length: 70,
                    chest: 120,
                    sleeve: 56,
                    title: 'XL — Extra Large (أوفرسايز واسع وطويل)',
                    desc: 'مقاس XL يوفر لك أقصى راحة وحرية حركة بقصة واسعة ومريحة مع طول إضافي مثالي لستايل الشارع العصري.'
                }
            };

            // Attempt to load live size specs & limits from Firestore
            try {
                const snap = await getDoc(doc(db, "settings", "sizeGuide"));
                if (snap.exists()) {
                    const data = snap.data();
                    if (data.limits) configLimits = { ...configLimits, ...data.limits };
                    if (data.sizes) {
                        ['M', 'L', 'XL'].forEach(sz => {
                            if (data.sizes[sz]) {
                                sizeSpecs[sz] = {
                                    ...sizeSpecs[sz],
                                    ...data.sizes[sz]
                                };
                            }
                        });
                        // Update table cells if custom specs from admin
                        ['M', 'L', 'XL'].forEach(sz => {
                            const row = container.querySelector(`tr[data-size-row="${sz}"]`);
                            if (row && sizeSpecs[sz]) {
                                const tds = row.querySelectorAll('td');
                                if (tds.length >= 4) {
                                    tds[1].textContent = `${sizeSpecs[sz].length} cm`;
                                    tds[2].textContent = `${sizeSpecs[sz].chest} cm`;
                                    tds[3].textContent = `${sizeSpecs[sz].sleeve} cm`;
                                }
                            }
                        });
                    }
                }
            } catch(e) {
                // Ignore network error and fall back gracefully
            }

            const calculate = () => {
                const h = parseFloat(heightInput ? heightInput.value : 0);
                const w = parseFloat(weightInput ? weightInput.value : 0);

                if (!h || !w || h <= 0 || w <= 0) {
                    if (recLetter) recLetter.textContent = '—';
                    if (recTitle) recTitle.textContent = 'يرجى إدخال طول ووزن صحيحين';
                    if (recDesc) recDesc.textContent = 'أدخل طولك ووزنك أعلاه لعرض المقاس الأنسب لك في قصة السويت شيرت.';
                    if (applyBtn) {
                        applyBtn.disabled = true;
                        applyBtn.style.opacity = '0.5';
                        applyBtn.style.cursor = 'not-allowed';
                    }
                    if (applyText) applyText.textContent = 'يرجى إدخال القياسات أولاً';
                    return;
                }

                // Unrealistic Inputs Guard
                if (h < 135 || h > 220 || w < 35 || w > 220) {
                    if (recLetter) recLetter.textContent = '!';
                    if (recTitle) recTitle.innerHTML = '<span style="color: #e53935;">أرقام غير واقعية (Unrealistic Numbers)</span>';
                    if (recDesc) recDesc.textContent = 'يرجى التأكد من إدخال طول ووزن واقعيين للحصول على توصية دقيقة.';
                    if (specLen) specLen.textContent = '—';
                    if (specChest) specChest.textContent = '—';
                    if (specSleeve) specSleeve.textContent = '—';
                    if (applyBtn) {
                        applyBtn.disabled = true;
                        applyBtn.style.opacity = '0.5';
                        applyBtn.style.cursor = 'not-allowed';
                    }
                    if (applyText) applyText.textContent = 'قياسات غير واقعية';
                    return;
                }

                // Supported Boundaries Check (Error handling: "Size is not available now")
                const maxW = configLimits.maxWeight || 105;
                const maxH = configLimits.maxHeight || 195;
                const minH = configLimits.minHeight || 150;
                const minW = configLimits.minWeight || 42;
                const bmi = w / Math.pow(h / 100, 2);

                if (w > maxW || h > maxH || w < minW || h < minH || bmi > 34) {
                    currentRecSize = null;
                    if (recLetter) recLetter.textContent = '—';
                    if (recTitle) recTitle.innerHTML = '<span style="color: #e53935; font-size: 1.15rem;">Size is not available now</span>';
                    if (specLen) specLen.textContent = '—';
                    if (specChest) specChest.textContent = '—';
                    if (specSleeve) specSleeve.textContent = '—';
                    if (recDesc) recDesc.innerHTML = 'نأسف، بناءً على قياساتك المدخلة، <strong>المقاس غير متوفر حالياً</strong> ضمن تشكيلة (M - L - XL). مقاساتنا الحالية تناسب حتى 105 كجم وطول 195 سم. نعمل قريباً على توفير مقاسات إضافية تناسبك.';
                    if (applyBtn) {
                        applyBtn.disabled = true;
                        applyBtn.style.opacity = '0.5';
                        applyBtn.style.cursor = 'not-allowed';
                    }
                    if (applyText) applyText.textContent = 'Size is not available now (المقاس غير متوفر حالياً)';

                    // Clear table highlight
                    const rows = container.querySelectorAll('#paneMeasurements tr[data-size-row]');
                    rows.forEach(r => {
                        r.classList.remove('highlighted');
                        const btn = r.querySelector('.mayo-sg-row-btn');
                        if (btn) btn.classList.remove('active');
                    });
                    return;
                }

                // Within range: Ground-Truth References:
                // 1) 184cm & 72kg => XL
                // 2) 180cm & 55kg => L
                const thL = configLimits.thresholdL || 177;
                const thXL = configLimits.thresholdXL || 183;

                let chosen = 'L';
                if (h >= thXL) {
                    if (w < 60 && currentFitPref === 'regular') {
                        chosen = 'L';
                    } else {
                        chosen = 'XL';
                    }
                } else if (h >= thL) {
                    if (w >= 78) {
                        chosen = 'XL';
                    } else {
                        chosen = 'L';
                    }
                } else if (h >= 171) {
                    if (w <= 60 && currentFitPref === 'regular') {
                        chosen = 'M';
                    } else if (w >= 80) {
                        chosen = 'XL';
                    } else {
                        chosen = 'L';
                    }
                } else {
                    if (w <= 67) {
                        chosen = 'M';
                    } else if (w <= 80) {
                        chosen = 'L';
                    } else {
                        chosen = 'XL';
                    }
                }

                currentRecSize = chosen;
                const spec = sizeSpecs[chosen] || sizeSpecs['L'];

                if (applyBtn) {
                    applyBtn.disabled = false;
                    applyBtn.style.opacity = '1';
                    applyBtn.style.cursor = 'pointer';
                }
                if (recLetter) recLetter.textContent = chosen;
                if (recTitle) recTitle.textContent = spec.title;
                if (specLen) specLen.textContent = `${spec.length} cm`;
                if (specChest) specChest.textContent = `${spec.chest} cm`;
                if (specSleeve) specSleeve.textContent = `${spec.sleeve} cm`;
                if (recDesc) recDesc.textContent = `بناءً على طولك (${h} سم) ووزنك (${w} كجم)، ${spec.desc}`;
                if (applyText) applyText.textContent = `تحديد مقاس ${chosen} الآن (Select Size ${chosen})`;

                // Highlight matching row in measurements table
                const rows = container.querySelectorAll('#paneMeasurements tr[data-size-row]');
                rows.forEach(r => {
                    const rowSize = r.getAttribute('data-size-row');
                    const btn = r.querySelector('.mayo-sg-row-btn');
                    if (rowSize === chosen) {
                        r.classList.add('highlighted');
                        if (btn) btn.classList.add('active');
                    } else {
                        r.classList.remove('highlighted');
                        if (btn) btn.classList.remove('active');
                    }
                });
            };

            // Input events
            if (heightInput) heightInput.addEventListener('input', calculate);
            if (weightInput) weightInput.addEventListener('input', calculate);

            // Preset chips
            container.querySelectorAll('[data-set-height]').forEach(chip => {
                chip.addEventListener('click', () => {
                    if (heightInput) {
                        heightInput.value = chip.getAttribute('data-set-height');
                        calculate();
                    }
                });
            });

            container.querySelectorAll('[data-set-weight]').forEach(chip => {
                chip.addEventListener('click', () => {
                    if (weightInput) {
                        weightInput.value = chip.getAttribute('data-set-weight');
                        calculate();
                    }
                });
            });

            // Apply Size button
            if (applyBtn) {
                applyBtn.addEventListener('click', () => {
                    if (!currentRecSize) {
                        showToast("المقاس غير متوفر حالياً لتحديده", "error");
                        return;
                    }
                    const targetBtn = document.querySelector(`.size-btn[data-size="${currentRecSize}"]`);
                    if (targetBtn) {
                        if (targetBtn.disabled) {
                            showToast(`نأسف، مقاس ${currentRecSize} غير متوفر حالياً بالمخزون.`, 'error');
                            return;
                        }
                        targetBtn.click();
                        applyBtn.classList.add('applied');
                        if (applyText) applyText.textContent = `✓ تم تحديد مقاس ${currentRecSize} بنجاح!`;
                        showToast(`تم تحديد مقاس ${currentRecSize} بنجاح!`, 'success');
                        setTimeout(() => {
                            applyBtn.classList.remove('applied');
                            if (applyText) applyText.textContent = `تحديد مقاس ${currentRecSize} الآن (Select Size ${currentRecSize})`;
                        }, 2500);

                        const sel = document.getElementById('sizeSelector');
                        if (sel) {
                            sel.scrollIntoView({ behavior: 'smooth', block: 'center' });
                        }
                    } else {
                        showToast(`مقاس ${currentRecSize} غير متوفر في هذا المنتج`, 'error');
                    }
                });
            }

            // Table pick size buttons
            container.querySelectorAll('.mayo-sg-row-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    const sz = btn.getAttribute('data-pick-size');
                    const targetBtn = document.querySelector(`.size-btn[data-size="${sz}"]`);
                    if (targetBtn) {
                        if (targetBtn.disabled) {
                            showToast(`نأسف، مقاس ${sz} غير متوفر بالمخزون.`, 'error');
                            return;
                        }
                        targetBtn.click();
                        showToast(`تم تحديد مقاس ${sz}`, 'success');
                    }
                });
            });

            // Initial calculation
            calculate();
        }

        initMayoSizeGuide();

        const addBtn = document.getElementById('singleAddToCartBtn');
        if (addBtn) {
            addBtn.addEventListener('click', () => {
                if (!selectedSize) {
                    showToast(isReservation ? "Please select a size before reserving." : "Please select a size before adding to cart.", "error");
                    return;
                }
                const success = addToCart(product, selectedSize);
                if (success) {
                    if (isReservation) {
                        showToast("Product added to reservation!", "success");
                        const slideover = document.getElementById('cartSlideover');
                        if (slideover) slideover.classList.add('active');
                    } else {
                        if (window.innerWidth <= 768) {
                            showToast("Product added to cart!", "success");
                        } else {
                            const slideover = document.getElementById('cartSlideover');
                            if (slideover) slideover.classList.add('active');
                        }
                    }
                }
            });
        }

        // Carousel Event Listeners
        if (images.length > 1 && prevBtn && nextBtn) {
            prevBtn.addEventListener('click', () => {
                currentImgIndex = (currentImgIndex === 0) ? images.length - 1 : currentImgIndex - 1;
                updateCarouselImg();
            });

            nextBtn.addEventListener('click', () => {
                currentImgIndex = (currentImgIndex === images.length - 1) ? 0 : currentImgIndex + 1;
                updateCarouselImg();
            });
            
            [prevBtn, nextBtn].forEach(btn => {
                btn.addEventListener('mouseenter', () => btn.style.background = 'rgba(255,255,255,0.9)');
                btn.addEventListener('mouseleave', () => btn.style.background = 'rgba(255,255,255,0.7)');
            });
        }

        // Attach VirtualTryOn.art AI Virtual Try-On Button Handler
        window.currentSingleProduct = product;
        const singleVtoBtn = document.getElementById('singleVtoBtn');
        if (singleVtoBtn) {
            singleVtoBtn.addEventListener('click', (e) => {
                e.preventDefault();
                if (window.MayoVTO && typeof window.MayoVTO.openModal === 'function') {
                    window.MayoVTO.openModal(product);
                }
            });
        }

        // Run GSAP Animations for Product Page
        if (typeof gsap !== 'undefined') {
            gsap.fromTo('.gsap-main-img', { scale: 0.95, opacity: 0 }, { scale: 1, opacity: 1, duration: 1, ease: "power3.out" });
            gsap.fromTo('.gsap-details-item', 
                { y: 30, opacity: 0 }, 
                { y: 0, opacity: 1, duration: 0.8, stagger: 0.1, ease: "power2.out", delay: 0.2 }
            );
        }
    }

    // ----------------------------------------------------
    // 4. Shopping Cart Logic
    // ----------------------------------------------------
    let cart = JSON.parse(localStorage.getItem('mayo_cart')) || [];
    
    const cartBtn = document.getElementById('cartBtn');
    const cartCount = document.getElementById('cartCount');
    const cartSlideover = document.getElementById('cartSlideover');
    const closeCartBtn = document.getElementById('closeCartBtn');
    const cartItemsContainer = document.getElementById('cartItemsContainer');
    const cartTotal = document.getElementById('cartTotal');
    const checkoutBtn = document.getElementById('checkoutBtn');

    // ----------------------------------------------------
    // Promo Code System (Cart & Checkout)
    // ----------------------------------------------------
    let appliedPromo = null; // { id, code, discountType, discountValue, minOrderValue, usageLimit }
    let promoDiscountAmount = 0;

    function recalculatePromoDiscount() {
        const regularSubtotal = cart
            .filter(item => !item.isReservation && getEffectiveProductType(item) !== 'reservation')
            .reduce((sum, item) => sum + (item.price * item.qty), 0);

        if (!appliedPromo || regularSubtotal <= 0) {
            promoDiscountAmount = 0;
            return;
        }

        if (appliedPromo.minOrderValue && regularSubtotal < appliedPromo.minOrderValue) {
            const removedCode = appliedPromo.code;
            appliedPromo = null;
            promoDiscountAmount = 0;
            showToast(`Promo code "${removedCode}" removed: Minimum order of ${appliedPromo?.minOrderValue || 0} EGP not met.`, "error");
            return;
        }

        if (appliedPromo.discountType === 'percentage') {
            promoDiscountAmount = Math.round((regularSubtotal * (appliedPromo.discountValue / 100)) * 100) / 100;
        } else {
            promoDiscountAmount = Math.min(appliedPromo.discountValue, regularSubtotal);
        }
    }

    async function applyPromoCode(codeStr, source = 'cart') {
        const cleanCode = (codeStr || '').trim().toUpperCase();
        const msgEl = source === 'cart' ? document.getElementById('cartPromoMsg') : document.getElementById('chkPromoMsg');
        
        const showPromoMsg = (text, isError = true) => {
            if (msgEl) {
                msgEl.style.display = 'block';
                msgEl.style.color = isError ? '#d32f2f' : '#2e7d32';
                msgEl.textContent = text;
            }
            if (isError) showToast(text, "error");
        };

        if (!cleanCode) {
            showPromoMsg('Please enter a promo code.');
            return;
        }

        const regularSubtotal = cart
            .filter(item => !item.isReservation && getEffectiveProductType(item) !== 'reservation')
            .reduce((sum, item) => sum + (item.price * item.qty), 0);

        if (regularSubtotal <= 0) {
            showPromoMsg('Promo codes cannot be applied to reservations or an empty cart.');
            return;
        }

        try {
            const q = query(collection(db, "promoCodes"), where("code", "==", cleanCode));
            const snap = await getDocs(q);

            if (snap.empty) {
                showPromoMsg('Invalid promo code (كود الخصم غير صحيح).');
                return;
            }

            const promoDoc = snap.docs[0];
            const promoData = promoDoc.data();

            if (!promoData.isActive) {
                showPromoMsg('This promo code is currently inactive (كود الخصم غير مفعّل حالياً).');
                return;
            }

            if (promoData.usageLimit && (promoData.timesUsed || 0) >= promoData.usageLimit) {
                showPromoMsg('This promo code has reached its usage limit (تم استهلاك هذا الكود بالكامل).');
                return;
            }

            if (promoData.minOrderValue && regularSubtotal < promoData.minOrderValue) {
                showPromoMsg(`Minimum order value for this code is ${promoData.minOrderValue.toFixed(2)} EGP.`);
                return;
            }

            appliedPromo = {
                id: promoDoc.id,
                code: promoData.code,
                discountType: promoData.discountType,
                discountValue: promoData.discountValue,
                minOrderValue: promoData.minOrderValue || 0,
                usageLimit: promoData.usageLimit
            };

            recalculatePromoDiscount();

            if (msgEl) {
                msgEl.style.display = 'block';
                msgEl.style.color = '#2e7d32';
                msgEl.textContent = `Promo code "${appliedPromo.code}" applied!`;
            }
            showToast(`Promo code "${appliedPromo.code}" applied (-${promoDiscountAmount.toFixed(2)} EGP)!`, "success");

            updateCartUI();
            updateCheckoutDisplay();
        } catch(err) {
            console.error("Error applying promo code:", err);
            showPromoMsg('Error validating promo code.');
        }
    }

    function removePromoCode() {
        appliedPromo = null;
        promoDiscountAmount = 0;
        
        ['cartPromoMsg', 'chkPromoMsg'].forEach(id => {
            const el = document.getElementById(id);
            if (el) {
                el.style.display = 'none';
                el.textContent = '';
            }
        });

        ['cartPromoInput', 'chkPromoInput'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.value = '';
        });

        updateCartUI();
        updateCheckoutDisplay();
        showToast('Promo code removed.', 'success');
    }

    function setupPromoEventListeners() {
        const applyCartBtn = document.getElementById('applyCartPromoBtn');
        const cartInput = document.getElementById('cartPromoInput');
        const removeCartBtn = document.getElementById('removeCartPromoBtn');

        const applyChkBtn = document.getElementById('applyChkPromoBtn');
        const chkInput = document.getElementById('chkPromoInput');
        const removeChkBtn = document.getElementById('removeChkPromoBtn');

        if (applyCartBtn && cartInput) {
            applyCartBtn.addEventListener('click', () => applyPromoCode(cartInput.value, 'cart'));
            cartInput.addEventListener('keypress', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    applyPromoCode(cartInput.value, 'cart');
                }
            });
        }
        if (removeCartBtn) {
            removeCartBtn.addEventListener('click', removePromoCode);
        }

        if (applyChkBtn && chkInput) {
            applyChkBtn.addEventListener('click', () => applyPromoCode(chkInput.value, 'checkout'));
            chkInput.addEventListener('keypress', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    applyPromoCode(chkInput.value, 'checkout');
                }
            });
        }
        if (removeChkBtn) {
            removeChkBtn.addEventListener('click', removePromoCode);
        }
    }

    function updateCartUI() {
        if (!cartBtn) return;
        
        const totalItems = cart.reduce((sum, item) => sum + item.qty, 0);
        cartCount.textContent = totalItems;
        localStorage.setItem('mayo_cart', JSON.stringify(cart));

        cartItemsContainer.innerHTML = '';
        let total = 0;

        const hasReservation = cart.some(item => getEffectiveProductType(item) === 'reservation' || item.isReservation);
        const allReservation = cart.length > 0 && cart.every(item => getEffectiveProductType(item) === 'reservation' || item.isReservation);

        if (cart.length === 0) {
            cartItemsContainer.innerHTML = '<p style="text-align: center; opacity: 0.5; margin-top: 2rem;">Your cart is empty.</p>';
            if(checkoutBtn) {
                checkoutBtn.disabled = true;
                checkoutBtn.textContent = 'Proceed to Checkout';
            }
        } else {
            if(checkoutBtn) {
                checkoutBtn.disabled = false;
                if (allReservation) {
                    checkoutBtn.textContent = 'Proceed to Reservation (إتمام الحجز)';
                } else if (hasReservation) {
                    checkoutBtn.textContent = 'Proceed to Checkout & Reservation';
                } else {
                    checkoutBtn.textContent = 'Proceed to Checkout';
                }
            }
            cart.forEach((item, index) => {
                total += (item.price * item.qty);
                let img = item.selectedSizeImage || (item.images && item.images.length > 0 ? item.images[0] : (item.image || ''));
                const isItemReserve = (getEffectiveProductType(item) === 'reservation' || item.isReservation);
                
                let priceDisplayHtml = `${item.price.toFixed(2)} EGP`;
                if (isItemReserve) {
                    priceDisplayHtml = `<span style="text-decoration: line-through; opacity: 0.5; margin-right: 5px;">${item.price.toFixed(2)} EGP</span> <strong>0.00 EGP (مجاناً الآن)</strong>`;
                } else if (item.originalPrice && item.originalPrice > item.price) {
                    priceDisplayHtml = `<span style="text-decoration: line-through; opacity: 0.5; margin-right: 5px; font-size: 0.85em;">${item.originalPrice.toFixed(2)} EGP</span> <strong>${item.price.toFixed(2)} EGP</strong>`;
                }

                const itemDiv = document.createElement('div');
                itemDiv.className = 'cart-item fade-in-up';
                itemDiv.innerHTML = `
                    <div class="cart-item-img" style="background-image: url('${img}');"></div>
                    <div class="cart-item-info">
                        <h4 style="margin-bottom: 0.5rem; font-size: 1rem;">
                            ${item.name} (${item.size || 'N/A'})
                            ${isItemReserve ? '<span style="display:inline-block; font-size:0.65rem; background:#111; color:#fff; border:1px solid rgba(255,255,255,0.3); padding:1px 5px; border-radius:3px; margin-left:4px; font-weight:600; text-transform:uppercase;">Reservation</span>' : ''}
                        </h4>
                        <p style="margin-bottom: 0.5rem;">${priceDisplayHtml}</p>
                        <div style="display: flex; justify-content: space-between; align-items: center;">
                            <span style="font-size: 0.9rem;">Qty: ${item.qty}</span>
                            <button class="remove-btn" data-index="${index}">Remove</button>
                        </div>
                    </div>
                `;
                cartItemsContainer.appendChild(itemDiv);
            });
        }

        recalculatePromoDiscount();

        // Promo Code UI in Cart
        const cartPromoSection = document.getElementById('cartPromoSection');
        const cartPromoInputGroup = document.getElementById('cartPromoInputGroup');
        const cartPromoAppliedBox = document.getElementById('cartPromoAppliedBox');
        const cartPromoBadgeText = document.getElementById('cartPromoBadgeText');
        const cartSubtotalRow = document.getElementById('cartSubtotalRow');
        const cartSubtotal = document.getElementById('cartSubtotal');
        const cartDiscountRow = document.getElementById('cartDiscountRow');
        const cartDiscountDisplay = document.getElementById('cartDiscountDisplay');
        const cartDiscountLabel = document.getElementById('cartDiscountLabel');

        if (cartPromoSection) {
            if (allReservation || cart.length === 0) {
                cartPromoSection.style.display = 'none';
                if (cartSubtotalRow) cartSubtotalRow.style.display = 'none';
                if (cartDiscountRow) cartDiscountRow.style.display = 'none';
            } else {
                cartPromoSection.style.display = 'block';
                if (appliedPromo && promoDiscountAmount > 0) {
                    if (cartPromoInputGroup) cartPromoInputGroup.style.display = 'none';
                    if (cartPromoAppliedBox) cartPromoAppliedBox.style.display = 'flex';
                    if (cartPromoBadgeText) {
                        const tag = appliedPromo.discountType === 'percentage' ? `${appliedPromo.discountValue}%` : `${appliedPromo.discountValue} EGP`;
                        cartPromoBadgeText.textContent = `🏷️ ${appliedPromo.code} (${tag} OFF)`;
                    }
                    if (cartSubtotalRow) cartSubtotalRow.style.display = 'flex';
                    if (cartSubtotal) cartSubtotal.textContent = total.toFixed(2) + ' EGP';
                    if (cartDiscountRow) cartDiscountRow.style.display = 'flex';
                    if (cartDiscountDisplay) cartDiscountDisplay.textContent = `-${promoDiscountAmount.toFixed(2)} EGP`;
                    if (cartDiscountLabel) cartDiscountLabel.textContent = `Discount (${appliedPromo.code}):`;
                } else {
                    if (cartPromoInputGroup) cartPromoInputGroup.style.display = 'flex';
                    if (cartPromoAppliedBox) cartPromoAppliedBox.style.display = 'none';
                    if (cartSubtotalRow) cartSubtotalRow.style.display = 'none';
                    if (cartDiscountRow) cartDiscountRow.style.display = 'none';
                }
            }
        }

        if(cartTotal) {
            if (allReservation) {
                cartTotal.innerHTML = `0.00 EGP <span style="font-size: 0.75rem; font-weight: normal; opacity: 0.7; display: block;">(حجز بدون دفع مسبق)</span>`;
            } else {
                const finalCartTotal = Math.max(0, total - promoDiscountAmount);
                cartTotal.textContent = finalCartTotal.toFixed(2) + ' EGP';
            }
        }

        document.querySelectorAll('.remove-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const index = e.target.getAttribute('data-index');
                cart.splice(index, 1);
                updateCartUI();
            });
        });
    }

    function addToCart(product, size) {
        const isReservation = (getEffectiveProductType(product) === 'reservation');

        const hasRegular = cart.some(item => !item.isReservation && getEffectiveProductType(item) !== 'reservation');
        const hasReservationInCart = cart.some(item => item.isReservation || getEffectiveProductType(item) === 'reservation');

        if (isReservation && hasRegular) {
            if (confirm("يحتوي السلة على طلبات شراء عادية. نظام الحجز يعمل بشكل منفصل بدون دفع مسبق أو شحن.\n\nهل تريد تفريغ السلة والمتابعة بحجز هذا المنتج فقط؟")) {
                cart = [];
            } else {
                return false;
            }
        } else if (!isReservation && hasReservationInCart) {
            if (confirm("يحتوي السلة على حجز مسبق. طلبات الشراء العادية تتم بشكل منفصل مع الشحن والدفع.\n\nهل تريد تفريغ السلة والمتابعة بطلب هذا المنتج؟")) {
                cart = [];
            } else {
                return false;
            }
        }

        if (isReservation) {
            const allowedResSizes = (Array.isArray(product.reservationSizes) && product.reservationSizes.length > 0)
                ? product.reservationSizes
                : ['S', 'M', 'L', 'XL', 'XXL'];
            if (!allowedResSizes.includes(size)) {
                showToast(`Size ${size} is not available for reservation.`, "error");
                return false;
            }
        } else {
            let availableStock = 0;
            if (product.stock !== undefined) {
                if (typeof product.stock === 'object' && size) {
                    availableStock = product.stock[size] || 0;
                } else {
                    availableStock = typeof product.stock === 'number' ? product.stock : 0;
                }
            }

            const existingItem = cart.find(item => item.id === product.id && item.size === size);
            const currentQtyInCart = existingItem ? existingItem.qty : 0;

            if (currentQtyInCart >= availableStock) {
                showToast(`Sorry, only ${availableStock} items available for this size.`, "error");
                return false;
            }
        }

        const existingItem = cart.find(item => item.id === product.id && item.size === size);
        if (existingItem) {
            existingItem.qty += 1;
        } else {
            const selectedSizeImg = (product.sizeImages && product.sizeImages[size]) ? product.sizeImages[size] : null;
            cart.push({
                ...product,
                qty: 1,
                size: size,
                selectedSizeImage: selectedSizeImg,
                productType: product.productType || 'checkout',
                isReservation: isReservation
            });
        }
        updateCartUI();

        // Track AddToCart in Meta Pixel, TikTok Pixel & CAPI
        if (window.MayoTracker && typeof window.MayoTracker.trackAddToCart === 'function') {
            window.MayoTracker.trackAddToCart(product, size, 1);
        }

        return true;
    }

    // Expose helpers globally for Lucy Decart VTO studio
    window.addToCart = addToCart;
    window.openCartDrawer = () => {
        if (cartSlideover) cartSlideover.classList.add('active');
    };

    if (cartBtn) {
        cartBtn.addEventListener('click', () => {
            cartSlideover.classList.add('active');
        });
        closeCartBtn.addEventListener('click', () => {
            cartSlideover.classList.remove('active');
        });
    }

    updateCartUI();

    // ----------------------------------------------------
    // 5. Checkout Flow
    // ----------------------------------------------------
    const checkoutModal = document.getElementById('checkoutModal');
    const closeCheckoutBtn = document.getElementById('closeCheckoutBtn');
    const checkoutForm = document.getElementById('checkoutForm');
    const chkTotalDisplay = document.getElementById('chkTotalDisplay');
    const submitOrderBtn = document.getElementById('submitOrderBtn');

    function calculateShipping() {
        const gov = document.getElementById('chkGov')?.value;
        const city = document.getElementById('chkCity')?.value || '';
        if (!gov) return 0;
        
        const outskirts = ["أكتوبر", "اكتوبر", "التجمع الأول", "التجمع الاول", "التجمع الثالث", "التجمع الخامس", "التجمع", "الحوامدية", "الحوامديه", "البدرشين", "العياط", "الصف", "نكلا", "أوسيم", "اوسيم", "أبو النمرس", "ابو النمرس", "المناشي", "الرحاب", "الشروق", "مدينتي", "العبور", "الشيخ زايد", "زايد", "مدينة السلام", "بدر"];
        const isOutskirt = outskirts.some(o => city.includes(o));

        switch(gov) {
            case "القاهرة":
            case "الجيزة": return isOutskirt ? 130 : 110;
            case "الإسكندرية":
            case "القليوبية": return 120;
            case "المنوفية":
            case "الغربية":
            case "الدقهلية":
            case "كفر الشيخ":
            case "البحيرة":
            case "دمياط":
            case "بورسعيد":
            case "الإسماعيلية":
            case "السويس": return 150;
            case "بني سويف": return 50;
            case "الفيوم":
            case "المنيا": return 100;
            case "أسيوط":
            case "سوهاج":
            case "قنا":
            case "الأقصر":
            case "أسوان": return 110;
            case "البحر الأحمر":
            case "مطروح":
            case "الوادي الجديد":
            case "شمال سيناء":
            case "جنوب سيناء": return 225;
            default: return 110;
        }
    }

    function updateCheckoutDisplay() {
        const cartTotal = cart.reduce((sum, item) => sum + (item.price * item.qty), 0);
        const hasReservation = cart.some(item => getEffectiveProductType(item) === 'reservation' || item.isReservation);
        const allReservation = cart.length > 0 && cart.every(item => getEffectiveProductType(item) === 'reservation' || item.isReservation);
        const isReservationOrder = allReservation || hasReservation;

        recalculatePromoDiscount();

        const emailGroup = document.getElementById('chkEmailGroup') || document.getElementById('chkEmail')?.closest('.input-group');
        const shippingGroup = document.getElementById('chkShippingGroup');
        const paymentGroup = document.getElementById('chkPaymentMethodGroup') || document.getElementById('chkPaymentMethod')?.closest('.input-group');
        const shippingRow = document.getElementById('chkShippingRow');
        const reservationNotice = document.getElementById('chkReservationNotice');
        const totalLabel = document.getElementById('chkTotalLabel');
        const chkTotalDisplay = document.getElementById('chkTotalDisplay');
        const chkShippingDisplay = document.getElementById('chkShippingDisplay');
        const modalTitle = document.querySelector('#checkoutModal .modal-header h2');
        const chkEmail = document.getElementById('chkEmail');
        const chkGov = document.getElementById('chkGov');
        const chkCity = document.getElementById('chkCity');
        const chkStreet = document.getElementById('chkStreet');
        const chkPaymentMethod = document.getElementById('chkPaymentMethod');
        const chkProof = document.getElementById('chkProof');
        const paymentInstructions = document.getElementById('paymentInstructions');

        const chkPromoSection = document.getElementById('chkPromoSection');
        const chkPromoInputGroup = document.getElementById('chkPromoInputGroup');
        const chkPromoAppliedBox = document.getElementById('chkPromoAppliedBox');
        const chkPromoBadgeText = document.getElementById('chkPromoBadgeText');
        const chkSubtotalRow = document.getElementById('chkSubtotalRow');
        const chkSubtotalDisplay = document.getElementById('chkSubtotalDisplay');
        const chkDiscountRow = document.getElementById('chkDiscountRow');
        const chkDiscountDisplay = document.getElementById('chkDiscountDisplay');
        const chkDiscountLabel = document.getElementById('chkDiscountLabel');

        if (isReservationOrder) {
            // Reservation Mode: ONLY Name & Phone required! No payment, No shipping, No promo code.
            if (modalTitle) modalTitle.textContent = 'Reserve Item (حجز المنتج)';
            if (reservationNotice) reservationNotice.style.display = 'block';

            if (chkPromoSection) chkPromoSection.style.display = 'none';
            if (chkSubtotalRow) chkSubtotalRow.style.display = 'none';
            if (chkDiscountRow) chkDiscountRow.style.display = 'none';

            if (emailGroup) emailGroup.style.display = 'none';
            if (chkEmail) chkEmail.required = false;

            if (shippingGroup) shippingGroup.style.display = 'none';
            if (chkGov) chkGov.required = false;
            if (chkCity) chkCity.required = false;
            if (chkStreet) chkStreet.required = false;

            if (paymentGroup) paymentGroup.style.display = 'none';
            if (chkPaymentMethod) chkPaymentMethod.required = false;
            if (paymentInstructions) paymentInstructions.style.display = 'none';
            if (chkProof) chkProof.required = false;

            if (shippingRow) shippingRow.style.display = 'none';
            if (totalLabel) totalLabel.textContent = 'Amount Due Now (المبلغ المطلوب الآن):';
            if (chkTotalDisplay) {
                chkTotalDisplay.innerHTML = `<span style="color: #2e7d32; font-weight: bold;">0.00 EGP</span> <span style="font-size: 0.8rem; opacity: 0.7; font-weight: normal;">(مجاناً بدون دفع)</span>`;
            }

            if (submitOrderBtn) {
                submitOrderBtn.textContent = 'Confirm Reservation (تأكيد الحجز)';
            }
        } else {
            // Standard Checkout Mode
            if (modalTitle) modalTitle.textContent = 'Checkout';
            if (reservationNotice) reservationNotice.style.display = 'none';

            if (emailGroup) emailGroup.style.display = 'block';
            if (chkEmail) chkEmail.required = true;

            if (shippingGroup) shippingGroup.style.display = 'block';
            if (chkGov) chkGov.required = true;
            if (chkCity) chkCity.required = true;
            if (chkStreet) chkStreet.required = true;

            if (paymentGroup) paymentGroup.style.display = 'block';
            if (chkPaymentMethod) chkPaymentMethod.required = true;

            if (chkPromoSection) chkPromoSection.style.display = 'block';
            if (chkSubtotalRow) {
                chkSubtotalRow.style.display = 'flex';
                if (chkSubtotalDisplay) chkSubtotalDisplay.textContent = cartTotal.toFixed(2) + ' EGP';
            }

            if (appliedPromo && promoDiscountAmount > 0) {
                if (chkPromoInputGroup) chkPromoInputGroup.style.display = 'none';
                if (chkPromoAppliedBox) chkPromoAppliedBox.style.display = 'flex';
                if (chkPromoBadgeText) {
                    const tag = appliedPromo.discountType === 'percentage' ? `${appliedPromo.discountValue}%` : `${appliedPromo.discountValue} EGP`;
                    chkPromoBadgeText.textContent = `🏷️ ${appliedPromo.code} (${tag} OFF)`;
                }
                if (chkDiscountRow) chkDiscountRow.style.display = 'flex';
                if (chkDiscountDisplay) chkDiscountDisplay.textContent = `-${promoDiscountAmount.toFixed(2)} EGP`;
                if (chkDiscountLabel) chkDiscountLabel.textContent = `Discount (${appliedPromo.code}):`;
            } else {
                if (chkPromoInputGroup) chkPromoInputGroup.style.display = 'flex';
                if (chkPromoAppliedBox) chkPromoAppliedBox.style.display = 'none';
                if (chkDiscountRow) chkDiscountRow.style.display = 'none';
            }

            if (shippingRow) shippingRow.style.display = 'flex';
            if (totalLabel) totalLabel.textContent = 'Total Order (inc. Shipping):';

            const shipping = calculateShipping();
            const total = Math.max(0, cartTotal - promoDiscountAmount) + shipping;
            if (chkShippingDisplay) chkShippingDisplay.textContent = shipping > 0 ? shipping + ' EGP' : 'Select Gov';
            if (chkTotalDisplay) chkTotalDisplay.textContent = total.toFixed(2) + ' EGP';

            if (submitOrderBtn) {
                submitOrderBtn.textContent = 'Submit Order';
            }
        }
    }

    if (checkoutBtn) {
        checkoutBtn.addEventListener('click', () => {
            cartSlideover.classList.remove('active');
            updateCheckoutDisplay();
            checkoutModal.classList.add('active');

            // Track InitiateCheckout in Meta & TikTok
            if (window.MayoTracker && typeof window.MayoTracker.trackInitiateCheckout === 'function') {
                const total = cart.reduce((sum, item) => sum + (parseFloat(item.price || 0) * item.qty), 0);
                window.MayoTracker.trackInitiateCheckout(cart, total);
            }
        });
    }

    const egyptCities = {
        "القاهرة": ["مدينة نصر", "مصر الجديدة", "المعادي", "التجمع الخامس", "التجمع الأول", "التجمع الثالث", "الرحاب", "الشروق", "مدينتي", "بدر", "العبور", "مدينة السلام", "حلوان", "شبرا", "وسط البلد", "المقطم", "المرج", "عين شمس", "المطرية", "15 مايو", "أخرى"],
        "الجيزة": ["الجيزة", "6 أكتوبر", "الشيخ زايد", "الحوامدية", "البدرشين", "العياط", "الصف", "نكلا", "أوسيم", "أبو النمرس", "المناشي", "الدقي", "المهندسين", "العجوزة", "الهرم", "فيصل", "إمبابة", "الوراق", "بولاق الدكرور", "أخرى"],
        "الإسكندرية": ["الإسكندرية", "برج العرب", "سموحة", "المنتزه", "ميامي", "سيدي بشر", "العصافرة", "لوران", "جليم", "ستانلي", "سيدي جابر", "محطة الرمل", "المنشية", "بحري", "العجمي", "البيطاش", "الهانوفيل", "العامرية", "أخرى"],
        "القليوبية": ["بنها", "شبرا الخيمة", "قليوب", "الخانكة", "القناطر الخيرية", "طوخ", "العبور", "قها", "شبين القناطر", "كفر شكر", "أخرى"],
        "المنوفية": ["شبين الكوم", "منوف", "مدينة السادات", "أشمون", "تلا", "الشهداء", "قويسنا", "بركة السبع", "سرس الليان", "أخرى"],
        "الغربية": ["طنطا", "المحلة الكبرى", "زفتى", "السنطة", "قطور", "بسيون", "سمنود", "كفر الزيات", "أخرى"],
        "الدقهلية": ["المنصورة", "ميت غمر", "طلخا", "السنبلاوين", "دكرنس", "أجا", "منية النصر", "شربين", "بلقاس", "جمصة", "نبروه", "أخرى"],
        "كفر الشيخ": ["كفر الشيخ", "دسوق", "فوه", "مطوبس", "بلطيم", "الحامول", "بيلا", "الرياض", "سيدي سالم", "قلين", "أخرى"],
        "البحيرة": ["دمنهور", "كفر الدوار", "رشيد", "إدكو", "أبو المطامير", "أبو حمص", "الدلنجات", "المحمودية", "الرحمانية", "شبراخيت", "إيتاي البارود", "كوم حمادة", "وادي النطرون", "حوش عيسى", "مركز بدر", "أخرى"],
        "دمياط": ["دمياط", "دمياط الجديدة", "رأس البر", "فارسكور", "الزرقا", "كفر سعد", "كفر البطيخ", "السرو", "الروضة", "عزبة البرج", "ميت أبو غالب", "أخرى"],
        "بورسعيد": ["بورسعيد", "بورفؤاد", "جنوب بورسعيد", "الزهور", "الضواحي", "المناخ", "العرب", "الشرق", "أخرى"],
        "الإسماعيلية": ["الإسماعيلية", "فايد", "القصاصين", "التل الكبير", "القنطرة شرق", "القنطرة غرب", "أبو صوير", "أخرى"],
        "السويس": ["السويس", "حي الأربعين", "عتاقة", "الجناين", "فيصل", "أخرى"],
        "بني سويف": ["بني سويف", "بني سويف الجديدة", "الواسطى", "ناصر", "إهناسيا", "ببا", "الفشن", "سمسطا", "أخرى"],
        "الفيوم": ["الفيوم", "الفيوم الجديدة", "طامية", "سنورس", "إطسا", "أبشواي", "يوسف الصديق", "أخرى"],
        "المنيا": ["المنيا", "المنيا الجديدة", "العدوة", "مغاغة", "بني مزار", "مطاي", "سمالوط", "أبو قرقاص", "ملوي", "دير مواس", "أخرى"],
        "أسيوط": ["أسيوط", "أسيوط الجديدة", "ديروط", "القوصية", "أبنوب", "منفلوط", "أبو تيج", "الغنايم", "ساحل سليم", "البداري", "صدفا", "أخرى"],
        "سوهاج": ["سوهاج", "سوهاج الجديدة", "أخميم", "أخميم الجديدة", "البلينا", "المراغة", "المنشأة", "دار السلام", "جرجا", "جهينة", "ساقلتة", "طما", "طهطا", "أخرى"],
        "قنا": ["قنا", "قنا الجديدة", "أبو تشت", "فرشوط", "نجع حمادي", "الوقف", "دشنا", "قفط", "قوص", "نقادة", "أخرى"],
        "الأقصر": ["الأقصر", "الأقصر الجديدة", "الزينية", "البياضية", "القرنة", "أرمنت", "الطود", "إسنا", "أخرى"],
        "أسوان": ["أسوان", "أسوان الجديدة", "دراو", "كوم أمبو", "نصر النوبة", "إدفو", "الرديسية", "البصيلية", "السباعية", "أبو سمبل", "أخرى"],
        "البحر الأحمر": ["الغردقة", "رأس غارب", "سفاجا", "القصير", "مرسى علم", "الشلاتين", "حلايب", "أخرى"],
        "مطروح": ["مرسى مطروح", "الحمام", "العلمين", "الضبعة", "النجيلة", "سيدي براني", "السلوم", "سيوة", "أخرى"],
        "الوادي الجديد": ["الخارجة", "الداخلة", "الفرافرة", "باريس", "بلاط", "أخرى"],
        "شمال سيناء": ["العريش", "الشيخ زويد", "رفح", "بئر العبد", "الحسنة", "نخل", "أخرى"],
        "جنوب سيناء": ["الطور", "شرم الشيخ", "دهب", "نويبع", "طابا", "سانت كاترين", "أبو رديس", "أبو زنيمة", "رأس سدر", "أخرى"]
    };

    function populateCities() {
        const gov = document.getElementById('chkGov')?.value;
        const citySelect = document.getElementById('chkCity');
        if (!citySelect) return;
        
        citySelect.innerHTML = '<option value="">Select City / Area...</option>';
        if (gov && egyptCities[gov]) {
            egyptCities[gov].forEach(city => {
                const option = document.createElement('option');
                option.value = city;
                option.textContent = city;
                citySelect.appendChild(option);
            });
        }
    }

    const chkGovInput = document.getElementById('chkGov');
    const chkCityInput = document.getElementById('chkCity');
    if (chkGovInput) {
        chkGovInput.addEventListener('change', () => {
            populateCities();
            updateCheckoutDisplay();
        });
    }
    if (chkCityInput) chkCityInput.addEventListener('change', updateCheckoutDisplay);

    const chkPaymentMethod = document.getElementById('chkPaymentMethod');
    const paymentInstructions = document.getElementById('paymentInstructions');
    const chkProof = document.getElementById('chkProof');
    const instapayDetails = document.getElementById('instapayDetails');
    const walletDetails = document.getElementById('walletDetails');

    if (chkPaymentMethod) {
        chkPaymentMethod.addEventListener('change', () => {
            const method = chkPaymentMethod.value;

            // Track AddPaymentInfo in Meta & TikTok
            if (window.MayoTracker && typeof window.MayoTracker.trackAddPaymentInfo === 'function') {
                const total = cart.reduce((sum, item) => sum + (parseFloat(item.price || 0) * item.qty), 0);
                window.MayoTracker.trackAddPaymentInfo(method, total);
            }

            if (method === 'cod') {
                paymentInstructions.style.display = 'none';
                chkProof.required = false;
            } else {
                paymentInstructions.style.display = 'block';
                chkProof.required = true;
                
                if (method === 'instapay') {
                    instapayDetails.style.display = 'block';
                    walletDetails.style.display = 'none';
                } else if (method === 'wallet') {
                    instapayDetails.style.display = 'none';
                    walletDetails.style.display = 'block';
                }
            }
        });
    }

    if (closeCheckoutBtn) {
        closeCheckoutBtn.addEventListener('click', () => {
            checkoutModal.classList.remove('active');
        });
    }

    if (checkoutForm) {
        checkoutForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            
            const { addDoc, collection, doc, updateDoc, getDoc } = await import("https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js");
            
            const hasReservation = cart.some(item => getEffectiveProductType(item) === 'reservation' || item.isReservation);
            const allReservation = cart.length > 0 && cart.every(item => getEffectiveProductType(item) === 'reservation' || item.isReservation);
            const isReservationOrder = allReservation || hasReservation;

            // Security: Rate limiting on order submission (prevent rapid checkout spamming)
            const LAST_ORDER_KEY = 'mayo_last_order_ts';
            const lastOrderTs = parseInt(localStorage.getItem(LAST_ORDER_KEY) || '0', 10);
            if (Date.now() - lastOrderTs < 15000) {
                showToast('Please wait a few moments before placing another order.', 'error');
                return;
            }

            const name = document.getElementById('chkName')?.value?.trim();
            const phone = document.getElementById('chkPhone')?.value?.trim();

            if (!name || !phone) {
                showToast('Please enter your name and phone number.', 'error');
                return;
            }

            const paymentMethod = isReservationOrder 
                ? 'Free Reservation' 
                : (document.getElementById('chkPaymentMethod')?.value || 'cod');

            const proofFile = isReservationOrder ? null : document.getElementById('chkProof')?.files[0];
            
            if (!isReservationOrder && paymentMethod !== 'cod' && !proofFile) {
                showToast('Please upload the transfer receipt.', 'error');
                return;
            }

            submitOrderBtn.textContent = isReservationOrder ? 'Confirming Reservation...' : 'Verifying...';
            submitOrderBtn.disabled = true;

            try {
                let paymentProofUrl = '';
                
                if (proofFile) {
                    paymentProofUrl = await uploadToSupabase(proofFile, 'receipts');
                }

                // Security: Authoritative price & item validation to prevent client-side price tampering
                const verifiedItems = [];
                let verifiedCartTotal = 0;
                for (const item of cart) {
                    const matchedProduct = (window.allProducts || []).find(p => p.id === item.id);
                    const authoritativePrice = (matchedProduct && typeof matchedProduct.price === 'number') ? matchedProduct.price : (Number(item.price) || 0);
                    const validQty = Math.max(1, Math.min(100, parseInt(item.qty, 10) || 1));
                    verifiedItems.push({
                        id: item.id,
                        name: (matchedProduct && matchedProduct.name) || item.name,
                        price: authoritativePrice,
                        qty: validQty,
                        size: item.size || 'N/A',
                        image: item.selectedSizeImage || (item.images && item.images[0]) || item.image || '',
                        productType: item.productType || (isReservationOrder ? 'reservation' : 'checkout'),
                        isReservation: (item.productType === 'reservation' || item.isReservation === true || isReservationOrder)
                    });
                    verifiedCartTotal += (authoritativePrice * validQty);
                }

                const cartTotal = verifiedCartTotal;
                const discount = (!isReservationOrder && appliedPromo) ? promoDiscountAmount : 0;
                const shipping = isReservationOrder ? 0 : calculateShipping();
                const total = isReservationOrder ? 0 : (Math.max(0, cartTotal - discount) + shipping);
                const orderType = isReservationOrder ? 'Reservation' : 'Standard';

                // Dedicated reservation number for reservation orders
                let reservationNumber = null;
                if (isReservationOrder) {
                    reservationNumber = 'RES-' + Math.floor(1000 + Math.random() * 9000);
                }

                const addressString = isReservationOrder 
                    ? 'Reservation (No Shipping Required)' 
                    : `${document.getElementById('chkGov')?.value || ''} - ${document.getElementById('chkCity')?.value || ''} - ${document.getElementById('chkStreet')?.value || ''}`;
                
                const emailVal = isReservationOrder 
                    ? '' 
                    : (document.getElementById('chkEmail')?.value?.trim() || '');

                const orderData = {
                    customerName: name,
                    phone: phone,
                    email: emailVal,
                    address: addressString,
                    orderType: orderType,
                    isReservation: isReservationOrder,
                    reservationNumber: reservationNumber,
                    items: verifiedItems,
                    total: total,
                    estimatedItemTotal: cartTotal,
                    shipping: shipping,
                    promoCode: (!isReservationOrder && appliedPromo) ? appliedPromo.code : null,
                    discountAmount: discount,
                    paymentMethod: isReservationOrder ? 'Free Reservation (No Upfront Payment)' : paymentMethod,
                    paymentProofUrl: paymentProofUrl,
                    status: 'Pending',
                    createdAt: new Date()
                };

                // DEV SPACE Isolation: Tag test orders so production database & analytics are completely isolated
                if (window.MAYO_ENV && window.MAYO_ENV.database && window.MAYO_ENV.database.tagTestOrders) {
                    orderData.isTestOrder = true;
                    orderData.devEnvironment = window.MAYO_ENV.name;
                }

                submitOrderBtn.textContent = isReservationOrder ? 'Saving Reservation...' : 'Saving Order...';
                const docRef = await addDoc(collection(db, "orders"), orderData);
                localStorage.setItem(LAST_ORDER_KEY, String(Date.now()));

                // Track Purchase or Lead in Meta Pixel, TikTok Pixel & Conversions API (Idempotent & Deduplicated)
                if (window.MayoTracker) {
                    if (isReservationOrder) {
                        window.MayoTracker.trackLead(reservationNumber, orderData);
                    } else {
                        window.MayoTracker.trackPurchase(docRef.id, orderData);
                    }
                }

                // Increment promo code timesUsed if applied
                if (!isReservationOrder && appliedPromo && appliedPromo.id) {
                    try {
                        await updateDoc(doc(db, "promoCodes", appliedPromo.id), {
                            timesUsed: increment(1)
                        });
                    } catch(e) {
                        console.error("Error updating promo timesUsed:", e);
                    }
                }

                // ==========================================
                // Call Supabase Edge Function (WhatsApp Automation)
                // ==========================================
                try {
                    const supabaseFunctionUrl = 'https://wzsozoejzzwlkwxfxsse.supabase.co/functions/v1/order-automation';
                    
                    if (supabaseFunctionUrl !== 'YOUR_SUPABASE_FUNCTION_URL') {
                        // Fire and forget (don't await) so we don't block the user UI
                        fetch(supabaseFunctionUrl, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                                orderId: docRef.id,
                                reservationNumber: reservationNumber,
                                orderData: orderData
                            })
                        })
                        .then(res => res.json())
                        .then(data => console.log("EDGE FUNCTION RESULT:", data))
                        .catch(e => console.error("Edge Function fetch error:", e));
                    }
                } catch(e) {
                    console.error("Supabase Setup Error:", e);
                }

                // ==========================================
                // EmailJS Notification
                // ==========================================
                try {
                    const emailData = {
                        service_id: 'service_sb2i2gf',
                        template_id: 'template_blebs7e',
                        user_id: 'PSfGDWxQTd7p_vnrs',
                        template_params: {
                            'to_name': 'Admin',
                            'customer_name': orderData.customerName,
                            'total': isReservationOrder ? '0.00 EGP (Free Reservation)' : orderData.total,
                            'cc_email': 'ahmedaymans.a.g84@gmail.com',
                            'order_id': reservationNumber ? `${reservationNumber} (${docRef.id.substring(0,6).toUpperCase()})` : docRef.id.substring(0,8).toUpperCase(),
                            'orders_html': orderData.items.map(item => `
                                <tr>
                                    <td style="padding: 10px; border-bottom: 1px solid #eee;">
                                        <strong>${item.name}</strong><br>
                                        <span style="color: #666; font-size: 0.9em;">QTY: ${item.qty} ${item.isReservation ? '(Reservation)' : ''}</span>
                                    </td>
                                    <td style="padding: 10px; border-bottom: 1px solid #eee; text-align: right; font-weight: bold;">
                                        ${item.price} EGP
                                    </td>
                                </tr>
                            `).join(''),
                            'shipping_cost': orderData.shipping || 0,
                            'tax_cost': '0.00'
                        }
                    };

                    fetch('https://api.emailjs.com/api/v1.0/email/send', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(emailData)
                    }).then(res => {
                        if(!res.ok) console.error("EmailJS failed:", res.statusText);
                    }).catch(e => console.error("EmailJS Fetch Error:", e));
                } catch(e) {
                    console.error("EmailJS setup error:", e);
                }
                // ==========================================

                // Update stock for each item (Reservation is NOT affected by stock - skip reservation items!)
                for (const item of cart) {
                    if (item.id && !item.isReservation && item.productType !== 'reservation' && !isReservationOrder) {
                        try {
                            const productRef = doc(db, "products", item.id);
                            const productSnap = await getDoc(productRef);
                            if (productSnap.exists()) {
                                const currentStock = productSnap.data().stock;
                                if (currentStock !== undefined) {
                                    if (typeof currentStock === 'object' && item.size) {
                                        const oldSizeStock = currentStock[item.size] || 0;
                                        const newSizeStock = Math.max(0, oldSizeStock - item.qty);
                                        await updateDoc(productRef, { [`stock.${item.size}`]: newSizeStock });
                                    } else if (typeof currentStock === 'number') {
                                        const newStock = Math.max(0, currentStock - item.qty);
                                        await updateDoc(productRef, { stock: newStock });
                                    }
                                }
                            }
                        } catch(e) {
                            console.error("Error updating stock for", item.name, e);
                        }
                    }
                }

                if (isReservationOrder && reservationNumber) {
                    showToast(`تم تأكيد الحجز بنجاح #${reservationNumber}! سنتواصل معك فور توفر القطعة.`, "success");
                } else if (orderType === 'Reservation') {
                    showToast("تم تأكيد الحجز بنجاح! سنتواصل معك فور توفر القطعة.", "success");
                } else {
                    showToast("Order submitted successfully! We will verify your payment and contact you.", "success");
                }
                
                cart = [];
                appliedPromo = null;
                promoDiscountAmount = 0;
                updateCartUI();
                checkoutForm.reset();
                checkoutModal.classList.remove('active');

            } catch (error) {
                console.error("Order error:", error);
                showToast("An error occurred while submitting your order. Please try again.", "error");
            } finally {
                submitOrderBtn.textContent = 'Submit Order';
                submitOrderBtn.disabled = false;
            }
        });
    }

    // Contact Tracking (Instagram, TikTok, WhatsApp)
    document.querySelectorAll('a[href*="instagram.com"], a[href*="tiktok.com"], a[href*="wa.me"], .nav-social-icon, .social-btn').forEach(link => {
        link.addEventListener('click', () => {
            if (window.MayoTracker && typeof window.MayoTracker.trackContact === 'function') {
                const href = link.getAttribute('href') || '';
                const channel = href.includes('instagram') ? 'Instagram' : (href.includes('tiktok') ? 'TikTok' : 'WhatsApp');
                window.MayoTracker.trackContact(channel, href);
            }
        });
    });

    setupPromoEventListeners();

    // Suppress floating VTO button on non-product pages
    if (typeof window !== 'undefined') {
        const isProdPage = window.location.pathname.includes('product') || !!document.getElementById('singleProductContainer');
        if (!isProdPage) {
            const floatingVto = document.getElementById('mayoFloatingVto');
            if (floatingVto) {
                try { floatingVto.remove(); } catch (_) {}
            }
        }
    }
});
