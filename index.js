require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { createClient } = require('@supabase/supabase-js');
const multer = require('multer');
// fetch و FormData بە شێوەی گلۆباڵ لە Node.js v24 بەردەستن

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_KEY;
const supabase = createClient(supabaseUrl, supabaseKey);

const IMGBB_KEY = process.env.IMGBB_KEY;
const IMGBB_EXPIRATION = 172800; // 48 کاتژمێر

const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 },
});

function validateDealPayload(body) {
    const { shop_name, city, product_name, location_link } = body;
    if (!shop_name || !city || !product_name || !location_link)
        return 'Missing required fields: shop_name, city, product_name, location_link';
    const url = String(location_link).trim();
    if (!url.startsWith('http://') && !url.startsWith('https://'))
        return 'location_link must be a valid URL';
    return null;
}

// Health check
app.get('/', (req, res) => res.send('Dragonova API is running'));

// GET /api/deals
app.get('/api/deals', async (req, res) => {
    try {
        const { data, error } = await supabase
            .from('deals')
            .select('*')
            .order('created_at', { ascending: false });

        if (error) {
            console.error('Supabase GET error:', error);
            return res.status(500).json({ error: 'Failed to fetch deals' });
        }
        res.json(Array.isArray(data) ? data : []);
    } catch (err) {
        console.error('Unexpected error fetching deals:', err);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// POST /api/deals
app.post('/api/deals', async (req, res) => {
    try {
        const validationError = validateDealPayload(req.body);
        if (validationError) return res.status(400).json({ error: validationError });

        const payload = {
            shop_name: String(req.body.shop_name).trim(),
            city: String(req.body.city).trim(),
            product_name: String(req.body.product_name).trim(),
            description: String(req.body.description || '').trim(),
            old_price: String(req.body.old_price || '').trim(),
            new_price: String(req.body.new_price || '').trim(),
            phone_1: String(req.body.phone_1 || '').trim(),
            phone_2: String(req.body.phone_2 || '').trim(),
            image_url: String(req.body.image_url || '').trim(),
            location_link: String(req.body.location_link).trim(),
            created_at: new Date().toISOString(),
        };

        const { error } = await supabase
            .from('deals')
            .insert(payload)
            .select()
            .maybeSingle();

        if (error) {
            console.error('Supabase POST error:', error);
            return res.status(500).json({ error: 'Failed to create deal' });
        }

        res.status(201).json({ success: true });
    } catch (err) {
        console.error('Unexpected error inserting deal:', err);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// POST /api/upload – چارەسەری ڕاست
app.post('/api/upload', upload.single('image'), async (req, res) => {
    try {
        if (!req.file) {
            console.error('No file received');
            return res.status(400).json({ error: 'No image file provided' });
        }

        console.log('Received file:', req.file.originalname, req.file.size);

        // بەکارهێنانی FormDataـی نەیتیڤ – پێویست بە هیچ پاکیج نییە
        const formData = new FormData();
        // دەتوانیت بە شێوەی Buffer و ناوی فایل و content-type زیاد بکەیت
        const blob = new Blob([req.file.buffer], { type: req.file.mimetype });
        formData.append('image', blob, req.file.originalname);
        formData.append('expiration', String(IMGBB_EXPIRATION));

        const imgbbUrl = `https://api.imgbb.com/1/upload?key=${encodeURIComponent(IMGBB_KEY)}`;
        const imgResponse = await fetch(imgbbUrl, {
            method: 'POST',
            body: formData, // headers خۆکارانە دادەنرێت
        });

        const json = await imgResponse.json();

        if (!imgResponse.ok || !json?.success) {
            const errMsg = json?.error?.message || 'ImgBB upload failed';
            console.error('ImgBB error:', errMsg);
            return res.status(502).json({ error: errMsg });
        }

        const url = json?.data?.url || '';
        if (!url) return res.status(502).json({ error: 'No URL returned from ImgBB' });

        console.log('Upload successful:', url);
        res.json({ url });
    } catch (err) {
        console.error('Upload route error:', err);
        res.status(500).json({ error: 'Upload failed: ' + err.message });
    }
});

app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});