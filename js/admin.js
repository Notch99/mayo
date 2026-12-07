import { auth, db } from './firebase-config.js';
import { signInWithEmailAndPassword, onAuthStateChanged, signOut, setPersistence, browserSessionPersistence } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import { collection, addDoc, getDocs, getDoc, query, orderBy, updateDoc, doc, deleteDoc, onSnapshot, where, setDoc } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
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

// Security: Prevent Stored & Reflected XSS by escaping untrusted user content
export function escapeHtml(str) {
    if (str == null) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}
document.addEventListener('DOMContentLoaded', () => {
    const loginForm = document.getElementById('loginForm');
    const emailInput = document.getElementById('email');
    const passwordInput = document.getElementById('password');
    const errorMessage = document.getElementById('errorMessage');

    // Handle Login
    if (loginForm) {
        // Redirect to dashboard if already logged in
        onAuthStateChanged(auth, (user) => {
            if (user) {
                window.location.href = 'dashboard.html';
            }
        });

        const MAX_LOGIN_ATTEMPTS = 5;
        const LOCKOUT_MINUTES = 5;
        const ATTEMPTS_KEY = 'mayo_admin_failed_attempts';
        const LOCKOUT_KEY = 'mayo_admin_lockout_until';

        loginForm.addEventListener('submit', async (e) => {
            e.preventDefault();

            // Security: Rate limiting & Brute-force lockout
            const lockoutUntil = parseInt(localStorage.getItem(LOCKOUT_KEY) || '0', 10);
            if (Date.now() < lockoutUntil) {
                const remainingSecs = Math.ceil((lockoutUntil - Date.now()) / 1000);
                errorMessage.style.display = 'block';
                errorMessage.textContent = `Too many failed attempts. Login locked for ${remainingSecs}s.`;
                return;
            }

            const email = (emailInput.value || '').trim();
            const password = passwordInput.value;
            
            try {
                // Set persistence to browser session only (logs out when tab is closed)
                await setPersistence(auth, browserSessionPersistence);
                
                // Firebase secure login
                await signInWithEmailAndPassword(auth, email, password);
                
                // Reset failed attempts on successful login
                localStorage.removeItem(ATTEMPTS_KEY);
                localStorage.removeItem(LOCKOUT_KEY);
            } catch (error) {
                console.error("Login attempt failed:", error.code);
                
                let attempts = parseInt(localStorage.getItem(ATTEMPTS_KEY) || '0', 10) + 1;
                localStorage.setItem(ATTEMPTS_KEY, String(attempts));

                errorMessage.style.display = 'block';
                if (attempts >= MAX_LOGIN_ATTEMPTS) {
                    const lockTime = Date.now() + (LOCKOUT_MINUTES * 60 * 1000);
                    localStorage.setItem(LOCKOUT_KEY, String(lockTime));
                    errorMessage.textContent = `Too many failed attempts. Admin portal locked for ${LOCKOUT_MINUTES} minutes.`;
                } else {
                    const remaining = MAX_LOGIN_ATTEMPTS - attempts;
                    if (error.code === 'auth/invalid-credential' || error.code === 'auth/user-not-found' || error.code === 'auth/wrong-password') {
                        errorMessage.textContent = `Invalid email or password. (${remaining} attempts remaining).`;
                    } else {
                        errorMessage.textContent = `Authentication failed. (${remaining} attempts remaining).`;
                    }
                }
            }
        });
    }

    // Protection for dashboard
    if (window.location.pathname.includes('dashboard')) {
        // Hide body until auth is verified to prevent flickering
        document.body.style.display = 'none';

        let hasInitializedData = false;
        onAuthStateChanged(auth, (user) => {
            if (user) {
                // User is signed in, show the dashboard
                document.body.style.display = 'block';
                if (!hasInitializedData) {
                    hasInitializedData = true;
                    fetchOrders();
                    fetchProducts();
                    fetchPromoCodes();
                }
            } else {
                // No user is signed in, redirect to login
                window.location.href = 'admin.html';
            }
        });

        // Logout logic
        const logoutBtn = document.getElementById('logoutBtn');
        if (logoutBtn) {
            logoutBtn.addEventListener('click', async (e) => {
                e.preventDefault();
                try {
                    await signOut(auth);
                    // Redirect happens in onAuthStateChanged
                } catch (error) {
                    console.error("Logout error:", error);
                }
            });
        }

        // Add Product Logic
        window.currentAddImagesFiles = [];
        window.currentAddSizeImageFiles = { S: null, M: null, L: null, XL: null, XXL: null };
        const addProductForm = document.getElementById('addProductForm');
        const prodImageInput = document.getElementById('prodImage');

        function setupAddSizeImagePickers() {
            ['S', 'M', 'L', 'XL', 'XXL'].forEach(size => {
                const input = document.getElementById(`addSizeImg_${size}`);
                const prev = document.getElementById(`addSizeImgPrev_${size}`);
                const clearBtn = document.getElementById(`addClearSizeImg_${size}`);
                if (!input || !prev || !clearBtn) return;

                input.addEventListener('change', (e) => {
                    const file = e.target.files[0];
                    if (file) {
                        window.currentAddSizeImageFiles[size] = file;
                        const reader = new FileReader();
                        reader.onload = (re) => {
                            prev.style.backgroundImage = `url('${re.target.result}')`;
                            prev.innerHTML = '';
                            clearBtn.style.display = 'block';
                        };
                        reader.readAsDataURL(file);
                    }
                });

                clearBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    window.currentAddSizeImageFiles[size] = null;
                    input.value = '';
                    prev.style.backgroundImage = 'none';
                    prev.innerHTML = '<span style="font-size: 0.7rem; opacity: 0.4;">None</span>';
                    clearBtn.style.display = 'none';
                });
            });
        }
        setupAddSizeImagePickers();

        function resetAddSizeImagePickers() {
            window.currentAddSizeImageFiles = { S: null, M: null, L: null, XL: null, XXL: null };
            ['S', 'M', 'L', 'XL', 'XXL'].forEach(size => {
                const input = document.getElementById(`addSizeImg_${size}`);
                const prev = document.getElementById(`addSizeImgPrev_${size}`);
                const clearBtn = document.getElementById(`addClearSizeImg_${size}`);
                if (input) input.value = '';
                if (prev) {
                    prev.style.backgroundImage = 'none';
                    prev.innerHTML = '<span style="font-size: 0.7rem; opacity: 0.4;">None</span>';
                }
                if (clearBtn) clearBtn.style.display = 'none';
            });
        }
        
        window.renderAddImagesPreview = function() {
            const container = document.getElementById('addProdImagePreview');
            if (!container) return;
            container.innerHTML = '';
            window.currentAddImagesFiles.forEach((file, index) => {
                const div = document.createElement('div');
                div.style.position = 'relative';
                div.style.width = '80px';
                div.style.height = '100px';
                
                const img = document.createElement('img');
                img.src = URL.createObjectURL(file);
                img.style.width = '100%';
                img.style.height = '100%';
                img.style.objectFit = 'cover';
                img.style.borderRadius = '4px';
                
                const btn = document.createElement('button');
                btn.innerHTML = '&times;';
                btn.style.position = 'absolute';
                btn.style.top = '-5px';
                btn.style.right = '-5px';
                btn.style.background = 'red';
                btn.style.color = 'white';
                btn.style.border = 'none';
                btn.style.borderRadius = '50%';
                btn.style.width = '20px';
                btn.style.height = '20px';
                btn.style.cursor = 'pointer';
                btn.style.display = 'flex';
                btn.style.alignItems = 'center';
                btn.style.justifyContent = 'center';
                btn.style.fontSize = '12px';
                
                btn.onclick = (e) => {
                    e.preventDefault();
                    window.currentAddImagesFiles.splice(index, 1);
                    renderAddImagesPreview();
                };
                
                div.appendChild(img);
                div.appendChild(btn);
                container.appendChild(div);
            });
        };

        if (prodImageInput) {
            prodImageInput.addEventListener('change', (e) => {
                if (e.target.files.length > 0) {
                    window.currentAddImagesFiles.push(...Array.from(e.target.files));
                    renderAddImagesPreview();
                    e.target.value = ''; // Reset input so same file can be selected again
                }
            });
        }

        // Live Discount Calculator helper for Admin
        function updateDiscountBadge(origInputId, priceInputId, badgeId) {
            const origInput = document.getElementById(origInputId);
            const priceInput = document.getElementById(priceInputId);
            const badge = document.getElementById(badgeId);
            if (!origInput || !priceInput || !badge) return;

            const orig = parseFloat(origInput.value);
            const price = parseFloat(priceInput.value);

            if (!isNaN(orig) && !isNaN(price) && orig > price && price > 0) {
                const pct = Math.round(((orig - price) / orig) * 100);
                badge.textContent = `خصم ${pct}% OFF`;
                badge.style.display = 'inline-block';
            } else {
                badge.style.display = 'none';
                badge.textContent = '';
            }
        }

        ['prodOriginalPrice', 'prodPrice'].forEach(id => {
            document.getElementById(id)?.addEventListener('input', () => {
                updateDiscountBadge('prodOriginalPrice', 'prodPrice', 'prodDiscountBadge');
            });
        });

        ['editProdOriginalPrice', 'editProdPrice'].forEach(id => {
            document.getElementById(id)?.addEventListener('input', () => {
                updateDiscountBadge('editProdOriginalPrice', 'editProdPrice', 'editProdDiscountBadge');
            });
        });

        // Toggle reservation sizes & schedule groups in add product form
        const prodTypeInput = document.getElementById('prodType');
        const resSizesGroup = document.getElementById('resSizesGroup');
        const resScheduleGroup = document.getElementById('resScheduleGroup');
        if (prodTypeInput) {
            prodTypeInput.addEventListener('change', () => {
                const isRes = prodTypeInput.value === 'reservation';
                if (resSizesGroup) resSizesGroup.style.display = isRes ? 'block' : 'none';
                if (resScheduleGroup) resScheduleGroup.style.display = isRes ? 'block' : 'none';
            });
        }

        document.getElementById('clearReleaseDateBtn')?.addEventListener('click', () => {
            const el = document.getElementById('prodReleaseDate');
            if (el) el.value = '';
        });
        document.getElementById('editClearReleaseDateBtn')?.addEventListener('click', () => {
            const el = document.getElementById('editProdReleaseDate');
            if (el) el.value = '';
        });

        if (addProductForm) {
            addProductForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                const name = document.getElementById('prodName').value;
                const price = document.getElementById('prodPrice').value;
                const origPriceInput = document.getElementById('prodOriginalPrice');
                const origPriceVal = origPriceInput ? parseFloat(origPriceInput.value) : NaN;
                const originalPrice = (!isNaN(origPriceVal) && origPriceVal > 0) ? origPriceVal : null;
                const stockObj = {
                    'S': parseInt(document.getElementById('stockS').value) || 0,
                    'M': parseInt(document.getElementById('stockM').value) || 0,
                    'L': parseInt(document.getElementById('stockL').value) || 0,
                    'XL': parseInt(document.getElementById('stockXL').value) || 0,
                    'XXL': parseInt(document.getElementById('stockXXL').value) || 0
                };
                const category = document.getElementById('prodCategory').value;
                const productType = document.getElementById('prodType')?.value || 'checkout';
                const desc = document.getElementById('prodDesc').value;
                const imageFiles = document.getElementById('prodImage').files;
                const sizeChartFile = document.getElementById('prodSizeChart').files[0];
                const msg = document.getElementById('addProductMsg');
                const btn = document.getElementById('addProductBtn');

                const resSizes = [];
                ['S', 'M', 'L', 'XL', 'XXL'].forEach(size => {
                    const el = document.getElementById(`resSize_${size}`);
                    if (el && el.checked) resSizes.push(size);
                });

                btn.textContent = 'Saving Product...';
                btn.disabled = true;

                try {
                    // 1. Upload Images to Supabase Storage Concurrently (Optional)
                    let imageUrls = [];
                    if (window.currentAddImagesFiles && window.currentAddImagesFiles.length > 0) {
                        btn.textContent = 'Uploading Images...';
                        const uploadPromises = window.currentAddImagesFiles.map(async (file) => {
                            return await uploadToSupabase(file, 'products');
                        });
                        imageUrls = await Promise.all(uploadPromises);
                    }

                    // 1.5 Upload Size Chart if exists (Optional)
                    let sizeChartUrl = null;
                    if (sizeChartFile) {
                        btn.textContent = 'Uploading Size Chart...';
                        sizeChartUrl = await uploadToSupabase(sizeChartFile, 'size_charts');
                    }

                    // 1.6 Upload Size-Specific Images if any (Optional)
                    const sizeImages = {};
                    for (const size of ['S', 'M', 'L', 'XL', 'XXL']) {
                        const sFile = window.currentAddSizeImageFiles[size];
                        if (sFile) {
                            btn.textContent = `Uploading Size ${size} Image...`;
                            const sUrl = await uploadToSupabase(sFile, 'size_images');
                            sizeImages[size] = sUrl;
                        }
                    }

                    // If no main product images were uploaded, but size-specific images exist, use them
                    if (imageUrls.length === 0 && Object.keys(sizeImages).length > 0) {
                        imageUrls = Object.values(sizeImages);
                    }

                    // 2. Save to Firestore
                    btn.textContent = 'Saving Product...';
                    const prodReleaseDateVal = (productType === 'reservation') ? (document.getElementById('prodReleaseDate')?.value || null) : null;
                    await addDoc(collection(db, "products"), {
                        name: name,
                        price: parseFloat(price),
                        originalPrice: originalPrice,
                        stock: stockObj,
                        category: category,
                        productType: productType,
                        releaseDate: prodReleaseDateVal,
                        reservationSizes: resSizes.length > 0 ? resSizes : ['S', 'M', 'L', 'XL', 'XXL'],
                        description: desc,
                        images: imageUrls,
                        image: imageUrls.length > 0 ? imageUrls[0] : '',
                        sizeChart: sizeChartUrl,
                        sizeImages: Object.keys(sizeImages).length > 0 ? sizeImages : null,
                        createdAt: new Date()
                    });
                    
                    msg.style.display = 'block';
                    msg.style.color = '#2e7d32';
                    msg.textContent = 'Product added successfully!';
                    
                    addProductForm.reset();
                    updateDiscountBadge('prodOriginalPrice', 'prodPrice', 'prodDiscountBadge');
                    window.currentAddImagesFiles = [];
                    renderAddImagesPreview();
                    resetAddSizeImagePickers();
                    
                    setTimeout(() => {
                        const addProductModal = document.getElementById('addProductModal');
                        if (addProductModal) addProductModal.classList.remove('active');
                        fetchProducts();
                    }, 1000);
                } catch (error) {
                    console.error("Error adding product: ", error);
                    msg.style.display = 'block';
                    msg.style.color = '#d32f2f';
                    msg.textContent = error.message || 'Error adding product.';
                } finally {
                    btn.textContent = 'Add Product';
                    btn.disabled = false;
                    setTimeout(() => { msg.style.display = 'none'; }, 3000);
                }
            });
        }

        // ----------------------------------------------------
        // Advanced Order Management
        // ----------------------------------------------------
        const ordersTableBody = document.getElementById('ordersTableBody');
        const generateDummyBtn = document.getElementById('generateDummyOrderBtn');
        const orderModal = document.getElementById('orderModal');
        const closeModalBtn = document.getElementById('closeModalBtn');
        const orderModalBody = document.getElementById('orderModalBody');

        // Close Modal
        if (closeModalBtn) {
            closeModalBtn.addEventListener('click', () => {
                orderModal.classList.remove('active');
            });
        }

        let allOrdersList = [];
        let currentOrderFilter = 'all';

        const orderFilterTabs = document.querySelectorAll('.order-tab');
        orderFilterTabs.forEach(tab => {
            tab.addEventListener('click', (e) => {
                orderFilterTabs.forEach(t => {
                    t.classList.remove('active');
                    t.style.background = 'transparent';
                    t.style.color = 'var(--color-text)';
                });
                e.target.classList.add('active');
                e.target.style.background = '#111';
                e.target.style.color = '#fff';
                currentOrderFilter = e.target.getAttribute('data-filter');
                renderOrdersTable();
            });
        });

        function renderOrdersTable() {
            if (!ordersTableBody) return;
            let filteredOrders = allOrdersList;
            if (currentOrderFilter === 'reservations') {
                filteredOrders = allOrdersList.filter(o => o.data.orderType === 'Reservation' || o.data.reservationNumber || (o.data.items && o.data.items.some(i => i.isReservation || i.productType === 'reservation')));
            } else if (currentOrderFilter === 'standard') {
                filteredOrders = allOrdersList.filter(o => !(o.data.orderType === 'Reservation' || o.data.reservationNumber || (o.data.items && o.data.items.some(i => i.isReservation || i.productType === 'reservation'))));
            }

            if (filteredOrders.length === 0) {
                ordersTableBody.innerHTML = '<tr><td colspan="6" style="padding: 2rem; text-align: center; opacity: 0.5;">No orders matching this filter.</td></tr>';
                return;
            }

            ordersTableBody.innerHTML = '';
            filteredOrders.forEach(item => {
                const data = item.data;
                const orderId = item.id;
                const dateStr = item.dateStr;
                const isReservationOrder = (data.orderType === 'Reservation') || (data.reservationNumber) || (data.items && data.items.some(i => i.isReservation || i.productType === 'reservation'));
                const resNumber = data.reservationNumber || (isReservationOrder ? `RES-${orderId.substring(0, 5).toUpperCase()}` : null);

                let statusColor = '#000';
                if (data.status === 'Pending') statusColor = '#ed6c02';
                if (data.status === 'Shipped') statusColor = '#0288d1';
                if (data.status === 'Delivered') statusColor = '#2e7d32';
                if (data.status === 'Cancelled') statusColor = '#d32f2f';

                const tr = document.createElement('tr');
                tr.style.cursor = 'pointer';
                tr.style.borderBottom = '1px solid var(--color-border)';

                const orderColHtml = isReservationOrder 
                    ? `<div>
                         <div style="display: flex; align-items: center; gap: 0.4rem;">
                             <strong style="color: #000; font-family: monospace; font-size: 0.95rem; letter-spacing: 0.5px;">#${resNumber}</strong>
                             <span style="background: #111; color: #fff; font-size: 0.65rem; padding: 0.15rem 0.4rem; border-radius: 3px; font-weight: bold; letter-spacing: 0.5px;">RESERVATION</span>
                         </div>
                         <span style="font-size: 0.72rem; opacity: 0.45; font-family: monospace;">Doc: #${orderId.substring(0, 6).toUpperCase()}</span>
                       </div>`
                    : `<span style="font-family: monospace; font-weight: 500;">#${orderId.substring(0, 6).toUpperCase()}</span>`;

                tr.innerHTML = `
                    <td style="padding: 1rem 0;">${orderColHtml}</td>
                    <td style="padding: 1rem 0; font-weight: 500;">${escapeHtml(data.customerName)}</td>
                    <td style="padding: 1rem 0;">${escapeHtml(dateStr)}</td>
                    <td style="padding: 1rem 0;">${isReservationOrder ? '0.00 EGP <span style="font-size:0.75rem; opacity:0.6;">(حجز)</span>' : (Number(data.total) || 0).toFixed(2) + ' EGP'}</td>
                    <td style="padding: 1rem 0;"><span style="color: ${statusColor}; font-weight: 500;">${escapeHtml(data.status)}</span></td>
                    <td style="padding: 1rem 0;">${(data.turboTracking || data.trackingNumber) ? `<a href="https://platform.turbo.info/" target="_blank" title="Track with Turbo" style="color: var(--color-text); text-decoration: underline; font-weight: bold; display: inline-flex; align-items: center; gap: 4px;"><span style="background: #e65100; color: #fff; font-size: 0.65rem; padding: 1px 5px; border-radius: 3px; font-weight: 700;">TURBO</span><span>${escapeHtml(data.turboTracking || data.trackingNumber)}</span></a>` : (isReservationOrder ? '<span style="opacity:0.6; font-size: 0.8rem;">No Shipping (حجز)</span>' : '<span style="opacity:0.5">-</span>')}</td>
                `;
                
                tr.addEventListener('click', () => openOrderDetails(orderId, data, dateStr));
                ordersTableBody.appendChild(tr);
            });
        }

        // Fetch and Render Orders (Real-time)
        function fetchOrders() {
            if (!ordersTableBody) return;
            try {
                const q = query(collection(db, "orders"), orderBy("createdAt", "desc"));
                
                // Using onSnapshot for real-time updates
                onSnapshot(q, (querySnapshot) => {
                    if (querySnapshot.empty) {
                        ordersTableBody.innerHTML = '<tr><td colspan="6" style="padding: 2rem; text-align: center; opacity: 0.5;">No orders found. Click "Generate Dummy Order" to test.</td></tr>';
                        const earningsEl = document.getElementById('totalEarningsOverview');
                        const ordersCountEl = document.getElementById('totalOrdersOverview');
                        if (earningsEl) earningsEl.textContent = '0.00 EGP';
                        if (ordersCountEl) ordersCountEl.textContent = '0';
                        return;
                    }

                    allOrdersList = [];
                    let totalEarnings = 0;
                    let totalOrdersCount = 0;

                    querySnapshot.forEach((documentSnapshot) => {
                        const data = documentSnapshot.data();
                        const orderId = documentSnapshot.id;
                        const dateStr = data.createdAt ? data.createdAt.toDate().toLocaleDateString() : 'Unknown';
                        
                        totalOrdersCount++;
                        if (data.status !== 'Cancelled') {
                            totalEarnings += (data.total || 0);
                        }
                        
                        allOrdersList.push({ id: orderId, data: data, dateStr: dateStr });
                    });
                    
                    renderOrdersTable();

                    const earningsEl = document.getElementById('totalEarningsOverview');
                    const ordersCountEl = document.getElementById('totalOrdersOverview');
                    if (earningsEl) earningsEl.textContent = totalEarnings.toFixed(2) + ' EGP';
                    if (ordersCountEl) ordersCountEl.textContent = totalOrdersCount;
                });
            } catch (error) {
                console.error("Error setting up orders listener: ", error);
                ordersTableBody.innerHTML = '<tr><td colspan="6" style="padding: 2rem; text-align: center; color: red;">Error loading orders.</td></tr>';
            }
        }

        // Open Order Details Modal
        window.updateOrderStatus = async function(orderId, newStatus) {
            try {
                const orderRef = doc(db, "orders", orderId);
                const orderSnap = await getDoc(orderRef);
                
                if (orderSnap.exists()) {
                    const orderData = orderSnap.data();
                    
                    // If changing TO Cancelled, restore stock (only for non-reservation items)
                    if (newStatus === 'Cancelled' && orderData.status !== 'Cancelled') {
                        if (orderData.items && orderData.items.length > 0) {
                            for (const item of orderData.items) {
                                if (item.id && !item.isReservation && item.productType !== 'reservation') {
                                    const productRef = doc(db, "products", item.id);
                                    const productSnap = await getDoc(productRef);
                                    if (productSnap.exists()) {
                                        const currentStock = productSnap.data().stock;
                                        if (currentStock !== undefined) {
                                            if (typeof currentStock === 'object' && item.size) {
                                                const oldSizeStock = currentStock[item.size] || 0;
                                                const newSizeStock = oldSizeStock + item.qty;
                                                await updateDoc(productRef, { [`stock.${item.size}`]: newSizeStock });
                                            } else if (typeof currentStock === 'number') {
                                                const newStock = currentStock + item.qty;
                                                await updateDoc(productRef, { stock: newStock });
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
                
                await updateDoc(orderRef, { status: newStatus });
                showToast("Status updated to " + newStatus, "success");
            } catch (e) {
                console.error("Error updating status: ", e);
                showToast("Failed to update status.", "error");
            }
        };

        function openOrderDetails(orderId, data, dateStr) {
            const isReservationOrder = (data.orderType === 'Reservation') || (data.reservationNumber) || (data.items && data.items.some(i => i.isReservation || i.productType === 'reservation'));
            const resNumber = data.reservationNumber || (isReservationOrder ? `RES-${orderId.substring(0, 5).toUpperCase()}` : null);
            const displayRef = isReservationOrder ? `#${resNumber}` : `#${orderId.substring(0, 6).toUpperCase()}`;

            // Generate WhatsApp Link
            const waText = isReservationOrder 
                ? `Hello ${data.customerName}, this is the MAYO team ✨\n\nWe are reaching out regarding your pre-order reservation ${displayRef}.\nWe will contact you as soon as your piece is ready!\n\nThank you for choosing MAYO 🖤`
                : `Hello ${data.customerName}, this is the MAYO team ✨\n\nWe are reaching out regarding your recent order ${displayRef}.\nOrder Total: ${(data.total || 0).toFixed(2)} EGP.\n\nCould you please confirm your shipping details so we can process your shipment?\n📍 Address: ${data.address}\n\nThank you for choosing MAYO 🖤`;

            const waMessage = encodeURIComponent(waText);
            const waLink = `https://wa.me/${data.phone.replace(/[^0-9]/g, '')}?text=${waMessage}`;
            
            // Generate Email Link
            const emailSubject = encodeURIComponent(`MAYO Update: ${displayRef}`);
            const emailBody = encodeURIComponent(`Dear ${data.customerName},\n\nThank you for choosing MAYO.\n\nBest regards,\nMAYO Team`);
            const emailLink = `mailto:${data.email}?subject=${emailSubject}&body=${emailBody}`;

            let paymentProofHtml = '';
            if (data.paymentProofUrl) {
                paymentProofHtml = `
                    <p style="margin-top: 0.5rem;"><strong>Payment Proof:</strong> <a href="${data.paymentProofUrl}" target="_blank" style="color: #0288d1; text-decoration: underline;">View Screenshot</a></p>
                `;
            }

            let reservationBanner = isReservationOrder ? `
                <div style="background: #111; color: #fff; border: 1px solid rgba(255,255,255,0.3); padding: 1rem 1.25rem; border-radius: 8px; margin-bottom: 1.5rem; display: flex; align-items: center; justify-content: space-between;">
                    <div>
                        <span style="font-size: 0.75rem; opacity: 0.7; display: block; text-transform: uppercase; letter-spacing: 1px;">Reservation Number (رقم الحجز)</span>
                        <strong style="font-size: 1.5rem; color: #fff; font-family: monospace; letter-spacing: 1px;">#${resNumber}</strong>
                    </div>
                    <div style="text-align: right;">
                        <span style="display: inline-block; background: rgba(255,255,255,0.2); padding: 0.25rem 0.6rem; border-radius: 4px; font-size: 0.8rem; font-weight: 600;">PRE-ORDER DROP</span>
                        <span style="display: block; font-size: 0.75rem; opacity: 0.5; margin-top: 0.2rem;">Doc: #${orderId.substring(0,6).toUpperCase()}</span>
                    </div>
                </div>
            ` : '';

            let itemsHtml = '';
            data.items.forEach(item => {
                const isItemReserve = item.isReservation || item.productType === 'reservation';
                itemsHtml += `
                    <div style="display: flex; justify-content: space-between; margin-bottom: 0.5rem; padding-bottom: 0.5rem; border-bottom: 1px dashed var(--color-border);">
                        <span>${Number(item.qty) || 1}x ${escapeHtml(item.name)} ${isItemReserve ? '<span style="font-size:0.75rem; font-weight:bold; opacity:0.8;">(Reservation)</span>' : ''}</span>
                        <span>${((Number(item.price) || 0) * (Number(item.qty) || 1)).toFixed(2)} EGP</span>
                    </div>
                `;
            });

            let promoDetailsHtml = '';
            if (data.promoCode && data.discountAmount > 0) {
                promoDetailsHtml = `
                    <div style="display: flex; justify-content: space-between; margin-top: 0.35rem; color: #2e7d32; font-weight: 600;">
                        <span>🏷️ Promo Code (${escapeHtml(data.promoCode)}):</span>
                        <span>-${(Number(data.discountAmount) || 0).toFixed(2)} EGP</span>
                    </div>
                `;
            }

            const statuses = ['Pending', 'Processing', 'Shipped', 'Delivered', 'Cancelled'];
            let statusOptions = statuses.map(s => `<option value="${escapeHtml(s)}" ${data.status === s ? 'selected' : ''}>${escapeHtml(s)}</option>`).join('');

            orderModalBody.innerHTML = `
                ${reservationBanner}
                <div style="margin-bottom: 1.5rem;">
                    <h3 style="margin-bottom: 0.5rem;">Customer Info</h3>
                    <p><strong>Name:</strong> ${escapeHtml(data.customerName)}</p>
                    <p><strong>Phone:</strong> ${escapeHtml(data.phone)}</p>
                    ${data.email && data.email !== 'N/A' ? `<p><strong>Email:</strong> ${escapeHtml(data.email)}</p>` : ''}
                    ${isReservationOrder ? `<p><strong>Order Type:</strong> <span style="background: #111; color: #fff; padding: 2px 6px; border-radius: 3px; font-size: 0.8rem; font-weight: bold;">Reservation (No Shipping)</span></p>` : `<p><strong>Address:</strong> ${escapeHtml(data.address)}</p>`}
                    ${paymentProofHtml}
                    ${(data.turboTracking || data.trackingNumber) ? `<p style="margin-top: 0.5rem;"><strong>Shipping (Turbo):</strong> <a href="https://platform.turbo.info/" target="_blank" style="color: #e65100; font-weight: bold; text-decoration: underline;">${escapeHtml(data.turboTracking || data.trackingNumber)}</a></p>` : ''}
                </div>
                
                <div style="margin-bottom: 1.5rem;">
                    <h3 style="margin-bottom: 0.5rem;">Order Items</h3>
                    ${itemsHtml}
                    ${isReservationOrder
                        ? `<div style="text-align: right; font-weight: bold; margin-top: 0.5rem; color: #2e7d32;">Paid: 0.00 EGP (Free Reservation) ${data.estimatedItemTotal ? `<span style="font-size:0.85rem; color: var(--color-text); opacity:0.7; font-weight: normal; display: block;">Items Value: ${(Number(data.estimatedItemTotal) || 0).toFixed(2)} EGP</span>` : ''}</div>`
                        : `
                            <div style="border-top: 1px solid var(--color-border); margin-top: 0.5rem; padding-top: 0.5rem;">
                                <div style="display: flex; justify-content: space-between; opacity: 0.7; font-size: 0.9rem;">
                                    <span>Subtotal:</span>
                                    <span>${(data.estimatedItemTotal || (data.total - (data.shipping || 0) + (data.discountAmount || 0))).toFixed(2)} EGP</span>
                                </div>
                                ${promoDetailsHtml}
                                <div style="display: flex; justify-content: space-between; opacity: 0.7; font-size: 0.9rem;">
                                    <span>Shipping:</span>
                                    <span>${(Number(data.shipping) || 0).toFixed(2)} EGP</span>
                                </div>
                                <div style="display: flex; justify-content: space-between; font-weight: bold; font-size: 1.1rem; margin-top: 0.5rem; border-top: 1px dashed var(--color-border); padding-top: 0.5rem;">
                                    <span>Total:</span>
                                    <span>${(Number(data.total) || 0).toFixed(2)} EGP</span>
                                </div>
                            </div>
                        `
                    }
                </div>

                <div style="margin-bottom: 1.5rem; display: flex; align-items: center; gap: 1rem;">
                    <h3 style="margin-bottom: 0;">Status:</h3>
                    <select class="status-dropdown" onchange="updateOrderStatus('${escapeHtml(orderId)}', this.value)">
                        ${statusOptions}
                    </select>
                </div>

                <div style="margin-bottom: 1.5rem;">
                    <h3 style="margin-bottom: 0.5rem;">Actions</h3>
                    <div class="contact-links">
                        <a href="${waLink}" target="_blank" style="color: #25D366; border-color: #25D366;">WhatsApp</a>
                        <a href="${emailLink}" style="color: #EA4335; border-color: #EA4335;">Email</a>
                        <button class="btn btn-primary" onclick="printInvoice('${escapeHtml(orderId)}', '${encodeURIComponent(JSON.stringify(data))}', '${escapeHtml(dateStr)}')" style="padding: 0.5rem 1rem; font-size: 0.8rem; margin-left: auto;">Print Invoice</button>
                    </div>
                </div>
            `;
            
            orderModal.classList.add('active');
        }

        // Print Invoice Logic
        window.printInvoice = function(orderId, dataStr, dateStr) {
            const data = JSON.parse(decodeURIComponent(dataStr));
            
            document.getElementById('invCustomerInfo').innerHTML = `
                ${escapeHtml(data.customerName)}<br>
                ${escapeHtml(data.address)}<br>
                ${escapeHtml(data.phone)}<br>
                ${escapeHtml(data.email)}
            `;
            
            document.getElementById('invOrderInfo').innerHTML = `
                Order #: ${escapeHtml(orderId.substring(0, 6).toUpperCase())}<br>
                Date: ${escapeHtml(dateStr)}<br>
                Status: ${escapeHtml(data.status)}
            `;
            
            let itemsHtml = '';
            data.items.forEach(item => {
                itemsHtml += `
                    <tr style="border-bottom: 1px solid #ddd;">
                        <td style="padding: 0.5rem 0;">${escapeHtml(item.name)}</td>
                        <td style="text-align: right; padding: 0.5rem 0;">${Number(item.qty) || 1}</td>
                        <td style="text-align: right; padding: 0.5rem 0;">${(Number(item.price) || 0).toFixed(2)}</td>
                        <td style="text-align: right; padding: 0.5rem 0;">${((Number(item.price) || 0) * (Number(item.qty) || 1)).toFixed(2)}</td>
                    </tr>
                `;
            });
            if (data.promoCode && data.discountAmount > 0) {
                itemsHtml += `
                    <tr style="border-bottom: 1px solid #ddd; color: #2e7d32; font-weight: bold;">
                        <td colspan="3" style="padding: 0.5rem 0;">Promo Code Discount (${escapeHtml(data.promoCode)})</td>
                        <td style="text-align: right; padding: 0.5rem 0;">-${(Number(data.discountAmount) || 0).toFixed(2)}</td>
                    </tr>
                `;
            }
            document.getElementById('invItemsBody').innerHTML = itemsHtml;
            document.getElementById('invTotalAmount').textContent = (Number(data.total) || 0).toFixed(2);
            
            window.print();
        };

        // Generate Dummy Order
        if (generateDummyBtn) {
            generateDummyBtn.addEventListener('click', async () => {
                generateDummyBtn.textContent = 'Generating...';
                generateDummyBtn.disabled = true;
                try {
                    await addDoc(collection(db, "orders"), {
                        customerName: "Ahmed Khaled",
                        email: "ahmed@example.com",
                        phone: "+201012345678",
                        address: "123 Nile Street, Maadi, Cairo, Egypt",
                        items: [
                            { name: "Signature Hoodie (Black)", qty: 1, price: 850 },
                            { name: "Essential Tee (White)", qty: 2, price: 450 }
                        ],
                        total: 1750,
                        status: "Pending",
                        createdAt: new Date()
                    });
                    fetchOrders();
                } catch (e) {
                    console.error("Error generating order: ", e);
                    showToast("Failed to generate order.", "error");
                } finally {
                    generateDummyBtn.textContent = 'Generate Dummy Order';
                    generateDummyBtn.disabled = false;
                }
            });
        }

        // Fetch and Render Products (Real-time)
        function fetchProducts() {
            const productsTableBody = document.getElementById('productsTableBody');
            if (!productsTableBody) return;
            try {
                const q = query(collection(db, "products"), orderBy("createdAt", "desc"));
                
                onSnapshot(q, (querySnapshot) => {
                    if (querySnapshot.empty) {
                        productsTableBody.innerHTML = '<tr><td colspan="6" style="padding: 2rem; text-align: center; opacity: 0.5;">No products found. Add a product above.</td></tr>';
                        return;
                    }

                    productsTableBody.innerHTML = '';
                    querySnapshot.forEach((documentSnapshot) => {
                        const data = documentSnapshot.data();
                        const prodId = documentSnapshot.id;
                        let isReservation = (data.productType === 'reservation');
                        let isScheduled = false;
                        let releaseDateStr = '';

                        if (isReservation && data.releaseDate) {
                            const releaseTime = new Date(data.releaseDate).getTime();
                            if (!isNaN(releaseTime)) {
                                if (Date.now() >= releaseTime) {
                                    // Scheduled release time has arrived! Auto-transition to checkout
                                    isReservation = false;
                                    updateDoc(doc(db, "products", prodId), { productType: 'checkout', releaseDate: null }).catch(e => console.error(e));
                                } else {
                                    isScheduled = true;
                                    const d = new Date(data.releaseDate);
                                    releaseDateStr = d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
                                }
                            }
                        }
                        
                        let totalStockDisplay = 'N/A';
                        if (data.stock !== undefined) {
                            if (typeof data.stock === 'object') {
                                totalStockDisplay = Object.values(data.stock).reduce((a, b) => a + b, 0);
                            } else {
                                totalStockDisplay = data.stock;
                            }
                        }

                        let stockColContent = totalStockDisplay;
                        if (isReservation) {
                            const resSizesStr = (data.reservationSizes && data.reservationSizes.length > 0)
                                ? data.reservationSizes.join(', ')
                                : 'All Sizes';
                            stockColContent = `<strong style="letter-spacing: 0.5px;">[${resSizesStr}]</strong><span style="font-size: 0.72rem; opacity: 0.6; display: block;">(Reservation)</span>`;
                        }

                        const typeBadge = isReservation
                            ? `<div>
                                 <span style="background: #111; color: #fff; border: 1px solid rgba(255,255,255,0.4); padding: 0.25rem 0.6rem; border-radius: 4px; font-size: 0.75rem; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px;">Reservation</span>
                                 ${isScheduled ? `<span style="display: block; font-size: 0.72rem; color: #2e7d32; font-weight: 600; margin-top: 0.35rem;" title="Scheduled Release">⏰ Drops: ${releaseDateStr}</span>` : ''}
                               </div>`
                            : `<span style="background: #2e7d32; color: #fff; padding: 0.25rem 0.6rem; border-radius: 4px; font-size: 0.75rem; font-weight: 600; text-transform: uppercase;">Checkout</span>`;

                        const hasDiscount = Boolean(data.originalPrice && data.originalPrice > data.price);
                        const discountPct = hasDiscount ? Math.round(((data.originalPrice - data.price) / data.originalPrice) * 100) : 0;
                        const priceDisplay = hasDiscount 
                            ? `<div>
                                 <span style="font-weight: 600;">${data.price.toFixed(2)} EGP</span>
                                 <div style="font-size: 0.78rem; opacity: 0.55; text-decoration: line-through;">${data.originalPrice.toFixed(2)} EGP</div>
                                 <span style="display: inline-block; margin-top: 2px; background: #000; color: #fff; font-size: 0.7rem; font-weight: 700; padding: 1px 6px; border-radius: 3px;">-${discountPct}%</span>
                               </div>`
                            : `<span style="font-weight: 600;">${data.price.toFixed(2)} EGP</span>`;

                        const tr = document.createElement('tr');
                        tr.style.borderBottom = '1px solid var(--color-border)';
                        tr.innerHTML = `
                            <td style="padding: 1rem 0; font-weight: 500;">${data.name}</td>
                            <td style="padding: 1rem 0;">${data.category}</td>
                            <td style="padding: 1rem 0;">${priceDisplay}</td>
                            <td style="padding: 1rem 0;">${typeBadge}</td>
                            <td style="padding: 1rem 0;">${stockColContent}</td>
                            <td style="padding: 1rem 0; text-align: right;">
                                <button onclick="toggleProductType('${prodId}', '${isReservation ? 'checkout' : 'reservation'}')" 
                                    style="background: ${isReservation ? '#2e7d32' : '#111'}; color: #fff; border: 1px solid var(--color-border); padding: 0.35rem 0.75rem; border-radius: 4px; cursor: pointer; font-size: 0.8rem; margin-right: 0.7rem; font-family: inherit; font-weight: 500; transition: all 0.2s;" 
                                    title="Quickly switch between Checkout and Reservation">
                                    ${isReservation ? 'Set Checkout' : 'Set Reservation'}
                                </button>
                                <button onclick="editProduct('${prodId}')" style="background: none; border: none; color: #1976d2; cursor: pointer; text-decoration: underline; font-family: inherit; margin-right: 0.8rem;">Edit</button>
                                <button onclick="deleteProduct('${prodId}')" style="background: none; border: none; color: #d32f2f; cursor: pointer; text-decoration: underline; font-family: inherit;">Delete</button>
                            </td>
                        `;
                        productsTableBody.appendChild(tr);
                    });
                });
            } catch (error) {
                console.error("Error setting up products listener: ", error);
                productsTableBody.innerHTML = '<tr><td colspan="6" style="padding: 2rem; text-align: center; color: red;">Error loading products.</td></tr>';
            }
        }

        window.toggleProductType = async function(prodId, newType) {
            try {
                const updatePayload = { productType: newType };
                if (newType === 'checkout') {
                    updatePayload.releaseDate = null;
                }
                await updateDoc(doc(db, "products", prodId), updatePayload);
                showToast(`Product set to ${newType === 'reservation' ? 'Reservation' : 'Checkout'}!`, "success");
            } catch (e) {
                console.error("Error switching product type:", e);
                showToast("Failed to update product status.", "error");
            }
        };

        let productToDelete = null;
        
        window.deleteProduct = function(prodId) {
            productToDelete = prodId;
            document.getElementById('confirmModal').classList.add('active');
        };

        const confirmDeleteBtn = document.getElementById('confirmDeleteBtn');
        const cancelDeleteBtn = document.getElementById('cancelDeleteBtn');

        if (confirmDeleteBtn && cancelDeleteBtn) {
            cancelDeleteBtn.addEventListener('click', () => {
                document.getElementById('confirmModal').classList.remove('active');
                productToDelete = null;
            });

            confirmDeleteBtn.addEventListener('click', async () => {
                if (productToDelete) {
                    try {
                        await deleteDoc(doc(db, "products", productToDelete));
                        fetchProducts();
                    } catch (e) {
                        console.error("Error deleting product: ", e);
                        alert("Error deleting product.");
                    } finally {
                        document.getElementById('confirmModal').classList.remove('active');
                        productToDelete = null;
                    }
                }
            });
        }

        // ----------------------------------------------------
        // Edit Product Logic
        // ----------------------------------------------------
        const editProductModal = document.getElementById('editProductModal');
        const closeEditProductModalBtn = document.getElementById('closeEditProductModalBtn');
        const editProductForm = document.getElementById('editProductForm');
        const editProductMsg = document.getElementById('editProductMsg');
        
        if (closeEditProductModalBtn) {
            closeEditProductModalBtn.addEventListener('click', () => {
                editProductModal.classList.remove('active');
            });
        }
        
        // Toggle reservation sizes & schedule in edit product form
        const editProdTypeInput = document.getElementById('editProdType');
        const editResSizesGroup = document.getElementById('editResSizesGroup');
        const editResScheduleGroup = document.getElementById('editResScheduleGroup');
        if (editProdTypeInput) {
            editProdTypeInput.addEventListener('change', () => {
                const isRes = editProdTypeInput.value === 'reservation';
                if (editResSizesGroup) editResSizesGroup.style.display = isRes ? 'block' : 'none';
                if (editResScheduleGroup) editResScheduleGroup.style.display = isRes ? 'block' : 'none';
            });
        }

        window.currentEditSizeImages = {};
        window.currentEditSizeImageNewFiles = { S: null, M: null, L: null, XL: null, XXL: null };

        function setupEditSizeImagePickers() {
            ['S', 'M', 'L', 'XL', 'XXL'].forEach(size => {
                const input = document.getElementById(`editSizeImg_${size}`);
                const prev = document.getElementById(`editSizeImgPrev_${size}`);
                const clearBtn = document.getElementById(`editClearSizeImg_${size}`);
                if (!input || !prev || !clearBtn) return;

                input.addEventListener('change', (e) => {
                    const file = e.target.files[0];
                    if (file) {
                        window.currentEditSizeImageNewFiles[size] = file;
                        const reader = new FileReader();
                        reader.onload = (re) => {
                            prev.style.backgroundImage = `url('${re.target.result}')`;
                            prev.innerHTML = '';
                            clearBtn.style.display = 'block';
                        };
                        reader.readAsDataURL(file);
                    }
                });

                clearBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    window.currentEditSizeImageNewFiles[size] = null;
                    if (window.currentEditSizeImages) {
                        delete window.currentEditSizeImages[size];
                    }
                    input.value = '';
                    prev.style.backgroundImage = 'none';
                    prev.innerHTML = '<span style="font-size: 0.7rem; opacity: 0.4;">None</span>';
                    clearBtn.style.display = 'none';
                });
            });
        }
        setupEditSizeImagePickers();

        function renderEditSizeImages(sizeImagesMap) {
            window.currentEditSizeImages = sizeImagesMap ? { ...sizeImagesMap } : {};
            window.currentEditSizeImageNewFiles = { S: null, M: null, L: null, XL: null, XXL: null };

            ['S', 'M', 'L', 'XL', 'XXL'].forEach(size => {
                const input = document.getElementById(`editSizeImg_${size}`);
                const prev = document.getElementById(`editSizeImgPrev_${size}`);
                const clearBtn = document.getElementById(`editClearSizeImg_${size}`);
                if (!prev || !clearBtn) return;
                if (input) input.value = '';

                const existingUrl = window.currentEditSizeImages[size];
                if (existingUrl) {
                    prev.style.backgroundImage = `url('${existingUrl}')`;
                    prev.innerHTML = '';
                    clearBtn.style.display = 'block';
                } else {
                    prev.style.backgroundImage = 'none';
                    prev.innerHTML = '<span style="font-size: 0.7rem; opacity: 0.4;">None</span>';
                    clearBtn.style.display = 'none';
                }
            });
        }

        window.editProduct = async function(prodId) {
            try {
                const docRef = doc(db, "products", prodId);
                const docSnap = await getDoc(docRef);
                
                if (docSnap.exists()) {
                    const data = docSnap.data();
                    document.getElementById('editProdId').value = prodId;
                    document.getElementById('editProdName').value = data.name || '';
                    document.getElementById('editProdPrice').value = data.price !== undefined ? data.price : '';
                    document.getElementById('editProdOriginalPrice').value = (data.originalPrice !== undefined && data.originalPrice !== null) ? data.originalPrice : '';
                    updateDiscountBadge('editProdOriginalPrice', 'editProdPrice', 'editProdDiscountBadge');
                    document.getElementById('editProdCategory').value = data.category || 'Hoodies';
                    const editProdTypeEl = document.getElementById('editProdType');
                    if (editProdTypeEl) {
                        editProdTypeEl.value = data.productType || 'checkout';
                        const isRes = (data.productType === 'reservation');
                        if (editResSizesGroup) editResSizesGroup.style.display = isRes ? 'block' : 'none';
                        if (editResScheduleGroup) editResScheduleGroup.style.display = isRes ? 'block' : 'none';
                    }
                    const editProdReleaseDateEl = document.getElementById('editProdReleaseDate');
                    if (editProdReleaseDateEl) {
                        editProdReleaseDateEl.value = data.releaseDate || '';
                    }

                    const savedResSizes = data.reservationSizes || ['S', 'M', 'L', 'XL', 'XXL'];
                    ['S', 'M', 'L', 'XL', 'XXL'].forEach(size => {
                        const cb = document.getElementById(`editResSize_${size}`);
                        if (cb) cb.checked = savedResSizes.includes(size);
                    });

                    document.getElementById('editProdDesc').value = data.description || '';
                    
                    document.getElementById('editProdStock_S').value = '';
                    document.getElementById('editProdStock_M').value = '';
                    document.getElementById('editProdStock_L').value = '';
                    document.getElementById('editProdStock_XL').value = '';
                    document.getElementById('editProdStock_XXL').value = '';
                    
                    if (data.stock && typeof data.stock === 'object') {
                        if (data.stock.S !== undefined) document.getElementById('editProdStock_S').value = data.stock.S;
                        if (data.stock.M !== undefined) document.getElementById('editProdStock_M').value = data.stock.M;
                        if (data.stock.L !== undefined) document.getElementById('editProdStock_L').value = data.stock.L;
                        if (data.stock.XL !== undefined) document.getElementById('editProdStock_XL').value = data.stock.XL;
                        if (data.stock.XXL !== undefined) document.getElementById('editProdStock_XXL').value = data.stock.XXL;
                    }
                    
                    window.currentEditImages = data.images && data.images.length > 0 ? [...data.images] : (data.image ? [data.image] : []);
                    renderEditImages();
                    renderEditSizeImages(data.sizeImages);
                    
                    editProductMsg.style.display = 'none';
                    editProductModal.classList.add('active');
                } else {
                    alert("Product not found!");
                }
            } catch(e) {
                console.error("Error fetching product details", e);
                alert("Error fetching product details.");
            }
        };
        
        window.renderEditImages = function() {
            const container = document.getElementById('editProdExistingImages');
            if (!container) return;
            container.innerHTML = '';
            window.currentEditImages.forEach((imgUrl, index) => {
                const div = document.createElement('div');
                div.style.position = 'relative';
                div.style.width = '80px';
                div.style.height = '100px';
                
                const img = document.createElement('img');
                img.src = imgUrl;
                img.style.width = '100%';
                img.style.height = '100%';
                img.style.objectFit = 'cover';
                img.style.borderRadius = '4px';
                
                const btn = document.createElement('button');
                btn.innerHTML = '&times;';
                btn.style.position = 'absolute';
                btn.style.top = '-5px';
                btn.style.right = '-5px';
                btn.style.background = 'red';
                btn.style.color = 'white';
                btn.style.border = 'none';
                btn.style.borderRadius = '50%';
                btn.style.width = '20px';
                btn.style.height = '20px';
                btn.style.cursor = 'pointer';
                btn.style.display = 'flex';
                btn.style.alignItems = 'center';
                btn.style.justifyContent = 'center';
                btn.style.fontSize = '12px';
                
                btn.onclick = (e) => {
                    e.preventDefault();
                    window.currentEditImages.splice(index, 1);
                    renderEditImages();
                };
                
                div.appendChild(img);
                div.appendChild(btn);
                container.appendChild(div);
            });
        };

        if (editProductForm) {
            editProductForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                
                const btn = document.getElementById('saveEditProductBtn');
                btn.textContent = 'Saving...';
                btn.disabled = true;
                
                editProductMsg.style.display = 'block';
                editProductMsg.style.color = 'inherit';
                editProductMsg.textContent = 'Uploading images if any...';
                
                try {
                    const prodId = document.getElementById('editProdId').value;
                    const stockS = document.getElementById('editProdStock_S').value;
                    const stockM = document.getElementById('editProdStock_M').value;
                    const stockL = document.getElementById('editProdStock_L').value;
                    const stockXL = document.getElementById('editProdStock_XL').value;
                    const stockXXL = document.getElementById('editProdStock_XXL').value;
                    
                    const stockObj = {};
                    if (stockS !== '') stockObj.S = parseInt(stockS, 10);
                    if (stockM !== '') stockObj.M = parseInt(stockM, 10);
                    if (stockL !== '') stockObj.L = parseInt(stockL, 10);
                    if (stockXL !== '') stockObj.XL = parseInt(stockXL, 10);
                    if (stockXXL !== '') stockObj.XXL = parseInt(stockXXL, 10);
                    
                    const files = document.getElementById('editProdImage').files;
                    let imageUrls = [];
                    
                    if (files.length > 0) {
                        for (let i = 0; i < files.length; i++) {
                            const url = await uploadToSupabase(files[i], 'products');
                            if (url) {
                                imageUrls.push(url);
                            }
                        }
                    }

                    // Upload any new size-specific images first so they can fallback to main image if needed
                    const finalSizeImages = { ...(window.currentEditSizeImages || {}) };
                    for (const size of ['S', 'M', 'L', 'XL', 'XXL']) {
                        const newFile = window.currentEditSizeImageNewFiles[size];
                        if (newFile) {
                            btn.textContent = `Uploading Size ${size} Image...`;
                            const sUrl = await uploadToSupabase(newFile, 'size_images');
                            finalSizeImages[size] = sUrl;
                        }
                    }
                    
                    let finalImages = [...(window.currentEditImages || []), ...imageUrls];
                    if (finalImages.length === 0 && Object.keys(finalSizeImages).length > 0) {
                        finalImages = Object.values(finalSizeImages);
                    }

                    const editResSizes = [];
                    ['S', 'M', 'L', 'XL', 'XXL'].forEach(size => {
                        const el = document.getElementById(`editResSize_${size}`);
                        if (el && el.checked) editResSizes.push(size);
                    });

                    const editProductTypeVal = document.getElementById('editProdType')?.value || 'checkout';
                    const editReleaseDateVal = (editProductTypeVal === 'reservation') ? (document.getElementById('editProdReleaseDate')?.value || null) : null;

                    const editOrigPriceVal = parseFloat(document.getElementById('editProdOriginalPrice').value);
                    const editOriginalPrice = (!isNaN(editOrigPriceVal) && editOrigPriceVal > 0) ? editOrigPriceVal : null;

                    const updateData = {
                        name: document.getElementById('editProdName').value,
                        price: parseFloat(document.getElementById('editProdPrice').value),
                        originalPrice: editOriginalPrice,
                        category: document.getElementById('editProdCategory').value,
                        productType: editProductTypeVal,
                        releaseDate: editReleaseDateVal,
                        reservationSizes: editResSizes.length > 0 ? editResSizes : ['S', 'M', 'L', 'XL', 'XXL'],
                        description: document.getElementById('editProdDesc').value,
                        stock: stockObj,
                        images: finalImages,
                        image: finalImages.length > 0 ? finalImages[0] : '',
                        sizeImages: Object.keys(finalSizeImages).length > 0 ? finalSizeImages : null
                    };
                    
                    editProductMsg.textContent = 'Updating database...';
                    
                    await updateDoc(doc(db, "products", prodId), updateData);
                    
                    editProductMsg.style.color = '#2e7d32';
                    editProductMsg.textContent = 'Product updated successfully!';
                    
                    setTimeout(() => {
                        editProductModal.classList.remove('active');
                        fetchProducts();
                    }, 1000);
                    
                } catch (error) {
                    console.error("Error updating product:", error);
                    editProductMsg.style.color = '#d32f2f';
                    editProductMsg.textContent = 'Error updating product. Check console.';
                } finally {
                    btn.textContent = 'Save Changes';
                    btn.disabled = false;
                }
            });
        }

        // ----------------------------------------------------
        // Promo Codes Management
        // ----------------------------------------------------
        const addPromoForm = document.getElementById('addPromoForm');
        const promoMsg = document.getElementById('promoMsg');
        const promoCodesTableBody = document.getElementById('promoCodesTableBody');
        const promoDiscountType = document.getElementById('promoDiscountType');
        const promoDiscountValueLabel = document.getElementById('promoDiscountValueLabel');
        const promoDiscountValue = document.getElementById('promoDiscountValue');

        if (promoDiscountType && promoDiscountValueLabel) {
            promoDiscountType.addEventListener('change', () => {
                if (promoDiscountType.value === 'percentage') {
                    promoDiscountValueLabel.textContent = 'Discount Value / القيمة (%) *';
                    promoDiscountValue.placeholder = 'e.g. 20';
                    promoDiscountValue.max = '100';
                } else {
                    promoDiscountValueLabel.textContent = 'Discount Value / القيمة (EGP) *';
                    promoDiscountValue.placeholder = 'e.g. 100';
                    promoDiscountValue.removeAttribute('max');
                }
            });
        }

        if (addPromoForm) {
            addPromoForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                const codeInput = document.getElementById('promoCodeInput');
                const code = codeInput.value.trim().toUpperCase();
                const discountType = promoDiscountType ? promoDiscountType.value : 'percentage';
                const discountVal = parseFloat(promoDiscountValue.value);
                const minOrder = parseFloat(document.getElementById('promoMinOrder').value) || 0;
                const usageLimitVal = document.getElementById('promoUsageLimit').value.trim();
                const usageLimit = usageLimitVal ? parseInt(usageLimitVal, 10) : null;
                const addPromoBtn = document.getElementById('addPromoBtn');

                if (!code) {
                    showToast('Please enter a valid coupon code.', 'error');
                    return;
                }

                if (isNaN(discountVal) || discountVal <= 0) {
                    showToast('Discount value must be greater than 0.', 'error');
                    return;
                }

                if (discountType === 'percentage' && discountVal > 100) {
                    showToast('Percentage discount cannot exceed 100%.', 'error');
                    return;
                }

                addPromoBtn.textContent = 'Creating...';
                addPromoBtn.disabled = true;

                try {
                    // Check if promo code already exists
                    const q = query(collection(db, "promoCodes"), where("code", "==", code));
                    const existing = await getDocs(q);
                    if (!existing.empty) {
                        promoMsg.style.display = 'block';
                        promoMsg.style.color = '#d32f2f';
                        promoMsg.textContent = `Promo code "${code}" already exists!`;
                        showToast(`Promo code "${code}" already exists!`, 'error');
                        return;
                    }

                    await addDoc(collection(db, "promoCodes"), {
                        code: code,
                        discountType: discountType,
                        discountValue: discountVal,
                        minOrderValue: minOrder,
                        usageLimit: usageLimit,
                        timesUsed: 0,
                        isActive: true,
                        createdAt: new Date()
                    });

                    promoMsg.style.display = 'block';
                    promoMsg.style.color = '#2e7d32';
                    promoMsg.textContent = `Promo code "${code}" created successfully!`;
                    showToast(`Promo code "${code}" created successfully!`, 'success');
                    addPromoForm.reset();
                    if (promoDiscountType) promoDiscountType.dispatchEvent(new Event('change'));
                } catch(err) {
                    console.error("Error creating promo code: ", err);
                    promoMsg.style.display = 'block';
                    promoMsg.style.color = '#d32f2f';
                    promoMsg.textContent = err.message || 'Error creating promo code.';
                    showToast('Failed to create promo code.', 'error');
                } finally {
                    addPromoBtn.textContent = 'Create Promo Code';
                    addPromoBtn.disabled = false;
                    setTimeout(() => { if (promoMsg) promoMsg.style.display = 'none'; }, 4000);
                }
            });
        }

        function fetchPromoCodes() {
            if (!promoCodesTableBody) return;
            try {
                const q = query(collection(db, "promoCodes"), orderBy("createdAt", "desc"));
                onSnapshot(q, (snapshot) => {
                    if (snapshot.empty) {
                        promoCodesTableBody.innerHTML = '<tr><td colspan="6" style="padding: 2rem; text-align: center; opacity: 0.5;">No promo codes created yet. Use the form above to add one.</td></tr>';
                        return;
                    }

                    promoCodesTableBody.innerHTML = '';
                    snapshot.forEach(docSnap => {
                        const data = docSnap.data();
                        const promoId = docSnap.id;
                        const isPerc = data.discountType === 'percentage';
                        const discountDisplay = isPerc ? `${data.discountValue}% OFF` : `${data.discountValue.toFixed(2)} EGP OFF`;
                        const minOrderDisplay = data.minOrderValue > 0 ? `${data.minOrderValue.toFixed(2)} EGP` : 'None';
                        const usageDisplay = `${data.timesUsed || 0} / ${data.usageLimit ? data.usageLimit : '∞'}`;
                        const statusBadge = data.isActive
                            ? `<span style="background: #2e7d32; color: #fff; padding: 0.25rem 0.6rem; border-radius: 4px; font-size: 0.75rem; font-weight: 600;">ACTIVE</span>`
                            : `<span style="background: #757575; color: #fff; padding: 0.25rem 0.6rem; border-radius: 4px; font-size: 0.75rem; font-weight: 600;">INACTIVE</span>`;

                        const tr = document.createElement('tr');
                        tr.style.borderBottom = '1px solid var(--color-border)';
                        tr.innerHTML = `
                            <td style="padding: 1rem 0;">
                                <span style="font-family: monospace; font-weight: 700; background: #111; color: #fff; border: 1px solid rgba(255,255,255,0.2); padding: 0.25rem 0.6rem; border-radius: 4px; letter-spacing: 1px; font-size: 0.85rem;">${data.code}</span>
                            </td>
                            <td style="padding: 1rem 0; font-weight: 600; color: #2e7d32;">${discountDisplay}</td>
                            <td style="padding: 1rem 0; opacity: 0.8;">${minOrderDisplay}</td>
                            <td style="padding: 1rem 0;">${usageDisplay}</td>
                            <td style="padding: 1rem 0;">${statusBadge}</td>
                            <td style="padding: 1rem 0; text-align: right;">
                                <button onclick="togglePromoStatus('${promoId}', ${Boolean(data.isActive)})" 
                                    style="background: ${data.isActive ? '#e0e0e0' : '#2e7d32'}; color: ${data.isActive ? '#000' : '#fff'}; border: none; padding: 0.35rem 0.75rem; border-radius: 4px; cursor: pointer; font-size: 0.78rem; font-family: inherit; font-weight: 500; margin-right: 0.6rem; transition: all 0.2s;">
                                    ${data.isActive ? 'Deactivate' : 'Activate'}
                                </button>
                                <button onclick="deletePromoCode('${promoId}', '${data.code}')" 
                                    style="background: none; border: none; color: #d32f2f; cursor: pointer; text-decoration: underline; font-family: inherit; font-size: 0.8rem;">
                                    Delete
                                </button>
                            </td>
                        `;
                        promoCodesTableBody.appendChild(tr);
                    });
                }, (error) => {
                    console.error("Error fetching promo codes: ", error);
                    promoCodesTableBody.innerHTML = '<tr><td colspan="6" style="padding: 2rem; text-align: center; color: red;">Error loading promo codes.</td></tr>';
                });
            } catch(e) {
                console.error("Error setting up promo codes listener: ", e);
            }
        }

        window.togglePromoStatus = async function(promoId, currentStatus) {
            try {
                await updateDoc(doc(db, "promoCodes", promoId), {
                    isActive: !currentStatus
                });
                showToast(`Promo code ${!currentStatus ? 'activated' : 'deactivated'} successfully!`, "success");
            } catch(e) {
                console.error("Error updating promo code status: ", e);
                showToast("Failed to update promo code status.", "error");
            }
        };

        window.deletePromoCode = async function(promoId, codeName) {
            if (confirm(`Are you sure you want to delete promo code "${codeName}"?`)) {
                try {
                    await deleteDoc(doc(db, "promoCodes", promoId));
                    showToast(`Promo code "${codeName}" deleted.`, "success");
                } catch(e) {
                    console.error("Error deleting promo code: ", e);
                    showToast("Failed to delete promo code.", "error");
                }
            }
        };

        // ----------------------------------------------------
        // Size Guide & Fit Finder Settings Management
        // ----------------------------------------------------
        const sizeGuideForm = document.getElementById('sizeGuideSettingsForm');
        const sizeGuideMsg = document.getElementById('sizeGuideMsg');
        const saveSizeGuideBtn = document.getElementById('saveSizeGuideBtn');
        const resetSizeGuideBtn = document.getElementById('resetSizeGuideBtn');

        const defaultSizeGuide = {
            title: "Round Neck Sweatshirt (Oversized Fit)",
            description: "Default size specs for MAYO Oversized apparel.",
            chartImageUrl: "images/mayo-size-chart.jpg",
            sizes: {
                M: { length: 66, chest: 112, sleeve: 54 },
                L: { length: 68, chest: 118, sleeve: 56 },
                XL: { length: 70, chest: 120, sleeve: 56 }
            },
            limits: {
                maxWeight: 105,
                minWeight: 42,
                maxHeight: 195,
                minHeight: 150,
                thresholdL: 177,
                thresholdXL: 183
            }
        };

        function populateSizeGuideInputs(data) {
            const sizes = data.sizes || defaultSizeGuide.sizes;
            const limits = data.limits || defaultSizeGuide.limits;

            if (sizes.M) {
                if (document.getElementById('sgLen_M')) document.getElementById('sgLen_M').value = sizes.M.length || 66;
                if (document.getElementById('sgChest_M')) document.getElementById('sgChest_M').value = sizes.M.chest || 112;
                if (document.getElementById('sgSleeve_M')) document.getElementById('sgSleeve_M').value = sizes.M.sleeve || 54;
            }
            if (sizes.L) {
                if (document.getElementById('sgLen_L')) document.getElementById('sgLen_L').value = sizes.L.length || 68;
                if (document.getElementById('sgChest_L')) document.getElementById('sgChest_L').value = sizes.L.chest || 118;
                if (document.getElementById('sgSleeve_L')) document.getElementById('sgSleeve_L').value = sizes.L.sleeve || 56;
            }
            if (sizes.XL) {
                if (document.getElementById('sgLen_XL')) document.getElementById('sgLen_XL').value = sizes.XL.length || 70;
                if (document.getElementById('sgChest_XL')) document.getElementById('sgChest_XL').value = sizes.XL.chest || 120;
                if (document.getElementById('sgSleeve_XL')) document.getElementById('sgSleeve_XL').value = sizes.XL.sleeve || 56;
            }

            if (limits) {
                if (document.getElementById('sgMaxWeight')) document.getElementById('sgMaxWeight').value = limits.maxWeight || 105;
                if (document.getElementById('sgMinWeight')) document.getElementById('sgMinWeight').value = limits.minWeight || 42;
                if (document.getElementById('sgMaxHeight')) document.getElementById('sgMaxHeight').value = limits.maxHeight || 195;
                if (document.getElementById('sgMinHeight')) document.getElementById('sgMinHeight').value = limits.minHeight || 150;
                if (document.getElementById('sgThresholdL')) document.getElementById('sgThresholdL').value = limits.thresholdL || 177;
                if (document.getElementById('sgThresholdXL')) document.getElementById('sgThresholdXL').value = limits.thresholdXL || 183;
            }
        }

        async function loadSizeGuideSettings() {
            try {
                const docRef = doc(db, "settings", "sizeGuide");
                const docSnap = await getDoc(docRef);
                if (docSnap.exists()) {
                    populateSizeGuideInputs(docSnap.data());
                } else {
                    populateSizeGuideInputs(defaultSizeGuide);
                }
            } catch(e) {
                console.error("Error loading size guide settings:", e);
                populateSizeGuideInputs(defaultSizeGuide);
            }
        }

        if (sizeGuideForm) {
            loadSizeGuideSettings();

            sizeGuideForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                if (saveSizeGuideBtn) {
                    saveSizeGuideBtn.disabled = true;
                    saveSizeGuideBtn.textContent = 'Saving...';
                }

                try {
                    const settingsData = {
                        title: "Round Neck Sweatshirt (Oversized Fit)",
                        description: "MAYO Size Guide & Fit Finder configuration",
                        chartImageUrl: "images/mayo-size-chart.jpg",
                        sizes: {
                            M: {
                                length: parseFloat(document.getElementById('sgLen_M')?.value) || 66,
                                chest: parseFloat(document.getElementById('sgChest_M')?.value) || 112,
                                sleeve: parseFloat(document.getElementById('sgSleeve_M')?.value) || 54
                            },
                            L: {
                                length: parseFloat(document.getElementById('sgLen_L')?.value) || 68,
                                chest: parseFloat(document.getElementById('sgChest_L')?.value) || 118,
                                sleeve: parseFloat(document.getElementById('sgSleeve_L')?.value) || 56
                            },
                            XL: {
                                length: parseFloat(document.getElementById('sgLen_XL')?.value) || 70,
                                chest: parseFloat(document.getElementById('sgChest_XL')?.value) || 120,
                                sleeve: parseFloat(document.getElementById('sgSleeve_XL')?.value) || 56
                            }
                        },
                        limits: {
                            maxWeight: parseFloat(document.getElementById('sgMaxWeight')?.value) || 105,
                            minWeight: parseFloat(document.getElementById('sgMinWeight')?.value) || 42,
                            maxHeight: parseFloat(document.getElementById('sgMaxHeight')?.value) || 195,
                            minHeight: parseFloat(document.getElementById('sgMinHeight')?.value) || 150,
                            thresholdL: parseFloat(document.getElementById('sgThresholdL')?.value) || 177,
                            thresholdXL: parseFloat(document.getElementById('sgThresholdXL')?.value) || 183
                        },
                        updatedAt: new Date()
                    };

                    await setDoc(doc(db, "settings", "sizeGuide"), settingsData);

                    if (sizeGuideMsg) {
                        sizeGuideMsg.style.display = 'block';
                        sizeGuideMsg.style.color = '#2e7d32';
                        sizeGuideMsg.textContent = 'تم حفظ إعدادات المقاسات بنجاح!';
                    }
                    showToast('تم حفظ إعدادات المقاسات بنجاح!', 'success');
                } catch(err) {
                    console.error("Error saving size guide settings:", err);
                    if (sizeGuideMsg) {
                        sizeGuideMsg.style.display = 'block';
                        sizeGuideMsg.style.color = '#d32f2f';
                        sizeGuideMsg.textContent = err.message || 'حدث خطأ أثناء الحفظ';
                    }
                    showToast('فشل حفظ إعدادات المقاسات', 'error');
                } finally {
                    if (saveSizeGuideBtn) {
                        saveSizeGuideBtn.disabled = false;
                        saveSizeGuideBtn.textContent = 'Save Settings / حفظ التعديلات';
                    }
                    setTimeout(() => { if (sizeGuideMsg) sizeGuideMsg.style.display = 'none'; }, 4000);
                }
            });

            if (resetSizeGuideBtn) {
                resetSizeGuideBtn.addEventListener('click', () => {
                    if (confirm("هل تريد استعادة قيم المقاسات الافتراضية؟")) {
                        populateSizeGuideInputs(defaultSizeGuide);
                        showToast("تمت استعادة الإعدادات الافتراضية. اضغط حفظ لتأكيد التغيير.", "info");
                    }
                });
            }

            // Simulator logic
            const simBtn = document.getElementById('adminSimTestBtn');
            const simHeight = document.getElementById('adminSimHeight');
            const simWeight = document.getElementById('adminSimWeight');
            const simResult = document.getElementById('adminSimResult');

            if (simBtn && simHeight && simWeight && simResult) {
                simBtn.addEventListener('click', () => {
                    const h = parseFloat(simHeight.value);
                    const w = parseFloat(simWeight.value);

                    if (isNaN(h) || isNaN(w) || h <= 0 || w <= 0) {
                        simResult.textContent = '❌ يرجى إدخال طول ووزن';
                        simResult.style.color = '#d32f2f';
                        return;
                    }

                    if (h < 135 || h > 220 || w < 35 || w > 220) {
                        simResult.textContent = '❌ أرقام غير واقعية (Unrealistic numbers)';
                        simResult.style.color = '#d32f2f';
                        return;
                    }

                    const maxW = parseFloat(document.getElementById('sgMaxWeight')?.value) || 105;
                    const maxH = parseFloat(document.getElementById('sgMaxHeight')?.value) || 195;
                    const minH = parseFloat(document.getElementById('sgMinHeight')?.value) || 150;
                    const minW = parseFloat(document.getElementById('sgMinWeight')?.value) || 42;
                    const thL = parseFloat(document.getElementById('sgThresholdL')?.value) || 177;
                    const thXL = parseFloat(document.getElementById('sgThresholdXL')?.value) || 183;

                    const bmi = w / Math.pow(h / 100, 2);

                    if (w > maxW || h > maxH || w < minW || h < minH || bmi > 34) {
                        simResult.innerHTML = `<span style="color: #d32f2f;">⚠️ Size is not available now</span> (خارج الحدود المتاحة)`;
                        return;
                    }

                    let chosen = 'L';
                    if (h >= thXL) {
                        chosen = 'XL';
                    } else if (h >= thL) {
                        if (w >= 78) chosen = 'XL';
                        else chosen = 'L';
                    } else if (h >= 171) {
                        if (w >= 80) chosen = 'XL';
                        else chosen = 'L';
                    } else {
                        if (w <= 67) chosen = 'M';
                        else if (w <= 80) chosen = 'L';
                        else chosen = 'XL';
                    }

                    simResult.innerHTML = `<span style="color: #2e7d32;">✔ المقاس المناسب: <strong>${chosen}</strong></span>`;
                });
            }
        }

    }
});
