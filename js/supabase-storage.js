// Supabase Storage Client (Free Tier, No Subscription Required)
const SUPABASE_URL = 'https://wzsozoejzzwlkwxfxsse.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Ind6c296b2Vqenp3bGt3eGZ4c3NlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTAyNzIzMzQsImV4cCI6MjEwNTg0ODMzNH0.vtCX064G0VFg7e8Bl8kzrNEreDhcF1K9pr5DVwm6QXQ';
const BUCKET = 'mayo-images';

/**
 * Uploads a file directly to Supabase Storage and returns its public URL.
 * @param {File|Blob} file 
 * @param {string} folder 
 * @returns {Promise<string>}
 */
export async function uploadToSupabase(file, folder = 'products') {
    if (!file) throw new Error('No file provided');

    // Security: Strict validation of file size (max 5MB)
    const MAX_FILE_SIZE = 5 * 1024 * 1024;
    if (file.size > MAX_FILE_SIZE) {
        throw new Error('File size exceeds the 5MB maximum limit.');
    }

    // Security: Strict validation of image MIME type
    const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/jpg'];
    const fileMime = (file.type || '').toLowerCase();
    if (!ALLOWED_MIME_TYPES.includes(fileMime)) {
        throw new Error('Only image files (JPEG, PNG, WebP) are allowed.');
    }

    // Security: Enforce safe extension matching
    const origName = file.name || 'image.jpg';
    const extMatch = origName.match(/\.([a-zA-Z0-9]+)$/);
    const ext = extMatch ? extMatch[1].toLowerCase() : 'jpg';
    const ALLOWED_EXTS = ['jpg', 'jpeg', 'png', 'webp'];
    if (!ALLOWED_EXTS.includes(ext)) {
        throw new Error('Disallowed file extension.');
    }

    // Create safe clean filename
    const cleanName = origName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const uniquePrefix = `${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const filePath = `${folder}/${uniquePrefix}_${cleanName}`;

    const uploadUrl = `${SUPABASE_URL}/storage/v1/object/${BUCKET}/${filePath}`;

    const response = await fetch(uploadUrl, {
        method: 'POST',
        headers: {
            'apikey': SUPABASE_ANON_KEY,
            'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
            'Content-Type': file.type || 'image/jpeg'
        },
        body: file
    });

    if (!response.ok) {
        let errMsg = `Upload failed with status ${response.status}`;
        try {
            const errData = await response.json();
            if (errData.message) errMsg = errData.message;
        } catch (_) {}
        throw new Error(errMsg);
    }

    // Return direct public URL
    return `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${filePath}`;
}
