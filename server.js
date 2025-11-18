// server.js
import express from "express";
import cors from "cors";
import { createClient } from "@supabase/supabase-js";
import dotenv from "dotenv";
import crypto from "crypto";
import multer from 'multer';
import decode from 'base64-arraybuffer';
import axios from 'axios';

// Konstanta
const FONNTE_TOKEN = 'ScSuD6CbrZakniT79zut';
const FONNTE_API_URL = 'https://api.fonnte.com/send';
const OTP_EXPIRY = 5 * 60 * 1000; // 5 menit dalam milliseconds



dotenv.config();

const app = express();
const allowedOrigins = [
  "https://admin.cleobarbercoffee.id",
  "http://localhost:5173",
  "http://localhost:52204" // opsional kalau kamu juga develop lokal
];

app.use(
  cors({
    origin: "*", // Izinkan semua domain
    methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);

app.use(express.json());

// Supabase client
const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_KEY
);


// Temporary storage untuk OTP (gunakan Redis untuk production)
const otpStorage = new Map();

// Generate OTP 6 digit
function generateOTP() {
  return Math.floor(100000 + Math.random() * 900000).toString();
}



const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB max
  },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('File harus berupa gambar'));
    }
  },
});

// POST upload single photo
app.post("/api/upload/photo", upload.single('photo'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "File tidak ditemukan"
      });
    }

    const file = req.file;
    const fileName = `${Date.now()}-${file.originalname}`;
    const filePath = `hair-styles/${fileName}`;

    // Upload to Supabase Storage
    const { data, error } = await supabase.storage
      .from('hair-style-photos')
      .upload(filePath, file.buffer, {
        contentType: file.mimetype,
        upsert: false
      });

    if (error) throw error;

    // Get public URL
    const { data: publicUrlData } = supabase.storage
      .from('hair-style-photos')
      .getPublicUrl(filePath);

    res.json({
      success: true,
      message: "Foto berhasil diupload",
      data: {
        path: data.path,
        url: publicUrlData.publicUrl
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST upload multiple photos (untuk log style)
app.post("/api/upload/photos/multiple", upload.array('photos', 8), async (req, res) => {
  try {
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({
        success: false,
        message: "File tidak ditemukan"
      });
    }

    const uploadPromises = req.files.map(async (file) => {
      const fileName = `${Date.now()}-${Math.random().toString(36).substring(7)}-${file.originalname}`;
      const filePath = `hair-styles/${fileName}`;

      const { data, error } = await supabase.storage
        .from('hair-style-photos')
        .upload(filePath, file.buffer, {
          contentType: file.mimetype,
          upsert: false
        });

      if (error) throw error;

      const { data: publicUrlData } = supabase.storage
        .from('hair-style-photos')
        .getPublicUrl(filePath);

      return {
        path: data.path,
        url: publicUrlData.publicUrl
      };
    });

    const uploadedPhotos = await Promise.all(uploadPromises);

    res.json({
      success: true,
      message: `${uploadedPhotos.length} foto berhasil diupload`,
      data: uploadedPhotos
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST upload from base64 (alternative method)
app.post("/api/upload/photo/base64", async (req, res) => {
  try {
    const { base64, fileName } = req.body;

    if (!base64) {
      return res.status(400).json({
        success: false,
        message: "Base64 data tidak ditemukan"
      });
    }

    // Remove data:image/xxx;base64, prefix if exists
    const base64Data = base64.replace(/^data:image\/\w+;base64,/, '');
    const buffer = decode(base64Data);

    const finalFileName = fileName || `${Date.now()}.jpg`;
    const filePath = `hair-styles/${finalFileName}`;

    // Upload to Supabase Storage
    const { data, error } = await supabase.storage
      .from('hair-style-photos')
      .upload(filePath, buffer, {
        contentType: 'image/jpeg',
        upsert: false
      });

    if (error) throw error;

    // Get public URL
    const { data: publicUrlData } = supabase.storage
      .from('hair-style-photos')
      .getPublicUrl(filePath);

    res.json({
      success: true,
      message: "Foto berhasil diupload",
      data: {
        path: data.path,
        url: publicUrlData.publicUrl
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// DELETE photo
app.delete("/api/upload/photo", async (req, res) => {
  try {
    const { path } = req.body;

    if (!path) {
      return res.status(400).json({
        success: false,
        message: "Path tidak ditemukan"
      });
    }

    const { error } = await supabase.storage
      .from('hair-style-photos')
      .remove([path]);

    if (error) throw error;

    res.json({
      success: true,
      message: "Foto berhasil dihapus"
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});


// ================= USERS =================
// Register User
app.post("/api/users", async (req, res) => {
  try {
    const { name, email, phone, birth_date } = req.body;

    const { data, error } = await supabase
      .from("users")
      .insert([
        {
          name,
          email,
          phone,
          birth_date,
          membership_level: "Silver",
          point_wallet: 0,
          qr_code: `QR-${Date.now()}`,
        },
      ])
      .select();

    if (error) throw error;
    res.json({ success: true, data: data[0] });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ================= AUTH =================

// REGISTER USER
app.post("/api/register", async (req, res) => {
  try {
    const { name, phone, password } = req.body;

    if (!name || !phone || !password) {
      return res.status(400).json({
        success: false,
        message: "Nama, nomor handphone, dan password wajib diisi",
      });
    }

    // Cek apakah user sudah ada
    const { data: existingUser, error: existingError } = await supabase
      .from("users")
      .select("*")
      .eq("phone", phone)
      .maybeSingle();

    if (existingError) throw existingError;
    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: "Nomor handphone sudah terdaftar",
      });
    }

    // Simpan user baru
    const { data, error } = await supabase
      .from("users")
      .insert([
        {
          name,
          phone,
          password, // langsung simpan plaintext
          membership_level: "Non-Member",
          point_wallet: 0,
          qr_code: `QR-${Date.now()}`,
          img_profile: 'https://ygtechdev.my.id/files/photo-1759652221377-749455907.png'
        },
      ])
      .select();

    if (error) throw error;

    res.status(201).json({
      success: true,
      message: "Registrasi berhasil",
      data: data[0],
    });
  } catch (err) {
    console.error("❌ Register Error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// LOGIN USER
app.post("/api/login", async (req, res) => {
  try {
    const { phone, password } = req.body;

    if (!phone || !password) {
      return res.status(400).json({
        success: false,
        message: "Nomor handphone dan password wajib diisi",
      });
    }

    // Cari user berdasarkan nomor HP
    const { data: user, error } = await supabase
      .from("users")
      .select("*")
      .eq("phone", phone)
      .single();

    if (error || !user) {
      return res.status(404).json({
        success: false,
        message: "Akun tidak ditemukan",
      });
    }

    // Bandingkan password langsung
    if (user.password !== password) {
      return res.status(401).json({
        success: false,
        message: "Password salah",
      });
    }

    res.json({
      success: true,
      message: "Login berhasil",
      user: {
        id: user.id,
        name: user.name,
        phone: user.phone,
        membership_level: user.membership_level,
        point_wallet: user.point_wallet,
        qr_code: user.qr_code,
        img_profile: user.img_profile
      },
    });
  } catch (err) {
    console.error("❌ Login Error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// Kirim OTP via Fonnte WhatsApp
// Fungsi bantu: normalisasi nomor HP ke format lokal (0812...)
function normalizePhoneNumber(phone) {
  if (!phone) return "";
  
  // Hilangkan spasi, tanda tambah, dan strip
  let normalized = phone.toString().replace(/[\s+()-]/g, "");

  // Jika diawali dengan 62 → ubah ke 0
  if (normalized.startsWith("62")) {
    normalized = "0" + normalized.slice(2);
  }

  // Jika diawali dengan +62 → ubah ke 0
  if (normalized.startsWith("+62")) {
    normalized = "0" + normalized.slice(3);
  }

  return normalized;
}

// ===================================================
// Kirim OTP
// ===================================================
app.post("/api/send-otp", async (req, res) => {
  try {
    const { phone } = req.body;

    if (!phone) {
      return res.status(400).json({
        success: false,
        message: "Nomor handphone wajib diisi",
      });
    }

    // Normalisasi nomor dulu
    const normalizedPhone = normalizePhoneNumber(phone);

    console.log("📞 Nomor input:", phone);
    console.log("✅ Nomor normalisasi:", normalizedPhone);

    // Cek user di database
    const { data: user, error } = await supabase
      .from("users")
      .select("*")
      .eq("phone", normalizedPhone)
      .single();

    if (error || !user) {
      return res.status(404).json({
        success: false,
        message:
          "Nomor handphone tidak terdaftar. Silakan daftar terlebih dahulu.",
      });
    }

    // Generate OTP
    const otp = generateOTP();
    const expiryTime = Date.now() + OTP_EXPIRY;

    // Simpan OTP ke memory
    otpStorage.set(normalizedPhone, {
      otp: otp,
      expiryTime: expiryTime,
      attempts: 0,
    });

    // Pesan OTP
    const message = `*Kode Verifikasi Login*\n\nHalo ${user.name},\n\nKode OTP Anda adalah: *${otp}*\n\nKode ini berlaku selama 5 menit.\nJangan bagikan kode ini kepada siapapun.\n\nTerima kasih! 🙏`;

    // Kirim via Fonnte
    const fonnteSend = await axios.post(
      FONNTE_API_URL,
      {
        target: normalizedPhone,
        message: message,
        countryCode: "62",
      },
      {
        headers: {
          Authorization: FONNTE_TOKEN,
        },
      }
    );

    console.log("Fonnte response:", fonnteSend.data);

    if (fonnteSend.data.status) {
      res.json({
        success: true,
        message: "Kode OTP berhasil dikirim ke WhatsApp",
        expiryTime: expiryTime,
      });
    } else {
      res.status(500).json({
        success: false,
        message: "Gagal mengirim OTP melalui WhatsApp",
        detail: fonnteSend.data,
      });
    }
  } catch (err) {
    console.error("❌ Send OTP Error:", err);
    res.status(500).json({
      success: false,
      message: "Terjadi kesalahan saat mengirim OTP",
      detail: err.message,
    });
  }
});

// ===================================================
// Verifikasi OTP
// ===================================================
app.post("/api/verify-otp", async (req, res) => {
  try {
    const { phone, otp } = req.body;

    if (!phone || !otp) {
      return res.status(400).json({
        success: false,
        message: "Nomor handphone dan OTP wajib diisi",
      });
    }

    // Normalisasi nomor
    const normalizedPhone = normalizePhoneNumber(phone);

    // Ambil data OTP dari storage
    const otpData = otpStorage.get(normalizedPhone);

    if (!otpData) {
      return res.status(400).json({
        success: false,
        message:
          "Kode OTP tidak ditemukan atau sudah kadaluarsa. Silakan kirim ulang.",
      });
    }

    // Cek expired
    if (Date.now() > otpData.expiryTime) {
      otpStorage.delete(normalizedPhone);
      return res.status(400).json({
        success: false,
        message: "Kode OTP sudah kadaluarsa. Silakan kirim ulang.",
      });
    }

    // Batas percobaan
    if (otpData.attempts >= 5) {
      otpStorage.delete(normalizedPhone);
      return res.status(429).json({
        success: false,
        message:
          "Terlalu banyak percobaan gagal. Silakan kirim ulang kode OTP.",
      });
    }

    // Verifikasi OTP
    if (otpData.otp !== otp) {
      otpData.attempts += 1;
      otpStorage.set(normalizedPhone, otpData);

      return res.status(401).json({
        success: false,
        message: `Kode OTP salah. Sisa percobaan: ${5 - otpData.attempts}`,
      });
    }

    // OTP benar → hapus dari storage
    otpStorage.delete(normalizedPhone);

    // Ambil user
    const { data: user, error } = await supabase
      .from("users")
      .select("*")
      .eq("phone", normalizedPhone)
      .single();

    if (error || !user) {
      return res.status(404).json({
        success: false,
        message: "User tidak ditemukan",
      });
    }

    res.json({
      success: true,
      message: "Login berhasil",
      user: {
        id: user.id,
        name: user.name,
        phone: user.phone,
        membership_level: user.membership_level,
        point_wallet: user.point_wallet,
        qr_code: user.qr_code,
        img_profile: user.img_profile,
      },
    });
  } catch (err) {
    console.error("❌ Verify OTP Error:", err);
    res.status(500).json({
      success: false,
      message: "Terjadi kesalahan saat verifikasi OTP",
      detail: err.message,
    });
  }
});


// Cleanup expired OTP (jalankan secara berkala)
setInterval(() => {
  const now = Date.now();
  for (const [phone, data] of otpStorage.entries()) {
    if (now > data.expiryTime) {
      otpStorage.delete(phone);
    }
  }
}, 60000); // Cleanup setiap 1 menit


app.get("/api/users/qrcode/:qr_code", async (req, res) => {
  try {
    const { qr_code } = req.params;

    // Query ke tabel users
    const { data, error } = await supabase
      .from("users")
      .select("*")
      .eq("qr_code", qr_code)
      .single();

    if (error) throw error;

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "User dengan QR Code tersebut tidak ditemukan",
      });
    }

    res.json({
      success: true,
      message: "User ditemukan",
      data,
    });
  } catch (err) {
    console.error("❌ Error get user by QR code:", err);
    res.status(500).json({
      success: false,
      message: err.message,
    });
  }
});





// ✅ GET all cabang
app.get("/api/cabang", async (req, res) => {
  try {
    const { data, error } = await supabase.from("cabang").select("*").order("id", { ascending: true });
    if (error) throw error;
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ GET cabang by ID
app.get("/api/cabang/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const { data, error } = await supabase.from("cabang").select("*").eq("id", id).single();
    if (error) throw error;

    res.json({ success: true, data });
  } catch (err) {
    res.status(404).json({ success: false, message: "Cabang tidak ditemukan" });
  }
});

// ✅ CREATE new cabang
app.post("/api/cabang", async (req, res) => {
  try {
    const { name, address, phone, manager_name, open_hours, photo_url, is_active } = req.body;
    const { data, error } = await supabase
      .from("cabang")
      .insert([{ name, address, phone, manager_name, open_hours, photo_url, is_active }])
      .select();

    if (error) throw error;
    res.json({ success: true, message: "Cabang berhasil ditambahkan", data: data[0] });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ UPDATE cabang
app.put("/api/cabang/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const updates = { ...req.body, updated_at: new Date() };

    const { data, error } = await supabase.from("cabang").update(updates).eq("id", id).select();
    if (error) throw error;

    if (!data.length)
      return res.status(404).json({ success: false, message: "Cabang tidak ditemukan" });

    res.json({ success: true, message: "Cabang berhasil diperbarui", data: data[0] });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ DELETE cabang
app.delete("/api/cabang/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const { error } = await supabase.from("cabang").delete().eq("id", id);
    if (error) throw error;

    res.json({ success: true, message: `Cabang dengan ID ${id} berhasil dihapus` });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});


// Get Users
app.get("/api/users", async (req, res) => {
  const { data, error } = await supabase.from("users").select("*");
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

// ================= MEMBERSHIP LEVELS =================
app.get("/api/membership-levels", async (req, res) => {
  const { data, error } = await supabase.from("membership_levels").select("*");
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});


app.put("/api/membership-levels/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const { name, min_points, benefits } = req.body;

    const { data, error } = await supabase
      .from("membership_levels")
      .update({ name, min_points, benefits })
      .eq("id", id)
      .select();

    if (error) throw error;
    if (data.length === 0)
      return res.status(404).json({ success: false, message: "Membership level not found" });

    res.json({ success: true, message: "Membership level updated successfully", data: data[0] });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ Delete membership level (DELETE)
app.delete("/api/membership-levels/:id", async (req, res) => {
  try {
    const { id } = req.params;

    const { error } = await supabase
      .from("membership_levels")
      .delete()
      .eq("id", id);

    if (error) throw error;

    res.json({ success: true, message: `Membership level with ID ${id} deleted successfully` });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});


// ====================== MEMBERSHIP TRANSACTIONS ======================

// ✅ Get all transactions (optional filter by status or merchant_ref)
app.get("/api/membership-transactions", async (req, res) => {
  try {
    const { status, merchant_ref } = req.query;
    let query = supabase
      .from("membership_transactions")
      .select("*")
      .order("created_at", { ascending: false });

    if (status) query = query.eq("status", status);
    if (merchant_ref) query = query.eq("merchant_ref", merchant_ref);

    const { data, error } = await query;
    if (error) throw error;
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ Get one transaction by ID
app.get("/api/membership-transactions/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const { data, error } = await supabase
      .from("membership_transactions")
      .select("*")
      .eq("id", id)
      .single();

    if (error) throw error;
    res.json({ success: true, data });
  } catch (err) {
    res.status(404).json({ success: false, message: "Transaction not found" });
  }
});

// ✅ Create new transaction
app.post("/api/membership-transactions", async (req, res) => {
  try {
    const {
      reference,
      merchant_ref,
      payment_method,
      amount,
      customer_name,
      customer_email,
      customer_phone,
      status = "UNPAID",
      checkout_url,
      paid_at,
    } = req.body;

    // Validation
    if (!reference || !merchant_ref || !payment_method || !amount) {
      return res.status(400).json({
        success: false,
        message: "Missing required fields: reference, merchant_ref, payment_method, amount",
      });
    }

    const { data, error } = await supabase
      .from("membership_transactions")
      .insert([
        {
          reference,
          merchant_ref,
          payment_method,
          amount,
          customer_name,
          customer_email,
          customer_phone,
          status,
          checkout_url,
          paid_at,
        },
      ])
      .select();

    if (error) throw error;

    res.json({
      success: true,
      message: "Transaction created successfully",
      data: data[0],
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ Update transaction
app.put("/api/membership-transactions/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const updates = req.body;

    const { data, error } = await supabase
      .from("membership_transactions")
      .update(updates)
      .eq("id", id)
      .select();

    if (error) throw error;
    if (!data || data.length === 0)
      return res.status(404).json({ success: false, message: "Transaction not found" });

    res.json({
      success: true,
      message: "Transaction updated successfully",
      data: data[0],
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ Delete transaction
app.delete("/api/membership-transactions/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const { error } = await supabase
      .from("membership_transactions")
      .delete()
      .eq("id", id);

    if (error) throw error;

    res.json({
      success: true,
      message: `Transaction with ID ${id} deleted successfully`,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});




// ================= BANNERS =================
app.get("/api/banners", async (req, res) => {
  try {
    const { type } = req.query;

    let query = supabase.from("banners").select("*").order("id", { ascending: false });
    if (type) query = query.eq("type", type);

    const { data, error } = await query;
    if (error) throw error;

    res.json({
      success: true,
      message: "Data banner berhasil diambil",
      data,
    });
  } catch (err) {
    console.error("❌ GET /api/banners error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ======================================================
// 🟨 GET - Banner berdasarkan ID
// ======================================================
app.get("/api/banners/:id", async (req, res) => {
  try {
    const { id } = req.params;

    const { data, error } = await supabase
      .from("banners")
      .select("*")
      .eq("id", id)
      .single();

    if (error) throw error;

    res.json({
      success: true,
      message: "Banner berhasil ditemukan",
      data,
    });
  } catch (err) {
    console.error("❌ GET /api/banners/:id error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ======================================================
// 🟦 POST - Tambah Banner (image_url dikirim dari FE)
// ======================================================
app.post("/api/banners", async (req, res) => {
  try {
    const { title, image_url, start_date, end_date, type } = req.body;

    if (!title || !image_url || !start_date || !end_date || !type) {
      return res.status(400).json({
        success: false,
        message:
          "Semua field (title, image_url, start_date, end_date, type) wajib diisi",
      });
    }

    const { data, error } = await supabase
      .from("banners")
      .insert([
        {
          title,
          image_url,
          start_date,
          end_date,
          type,
        },
      ])
      .select();

    if (error) throw error;

    res.json({
      success: true,
      message: "Banner berhasil ditambahkan",
      data: data[0],
    });
  } catch (err) {
    console.error("❌ POST /api/banners error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ======================================================
// 🟧 PUT - Update Banner
// ======================================================
app.put("/api/banners/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const { title, image_url, start_date, end_date, type } = req.body;

    const updates = {};
    if (title !== undefined) updates.title = title;
    if (image_url !== undefined) updates.image_url = image_url;
    if (start_date !== undefined) updates.start_date = start_date;
    if (end_date !== undefined) updates.end_date = end_date;
    if (type !== undefined) updates.type = type;

    const { data, error } = await supabase
      .from("banners")
      .update(updates)
      .eq("id", id)
      .select();

    if (error) throw error;

    if (!data || data.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Banner tidak ditemukan",
      });
    }

    res.json({
      success: true,
      message: "Banner berhasil diperbarui",
      data: data[0],
    });
  } catch (err) {
    console.error("❌ PUT /api/banners/:id error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ======================================================
// 🟥 DELETE - Hapus Banner
// ======================================================
app.delete("/api/banners/:id", async (req, res) => {
  try {
    const { id } = req.params;

    const { error } = await supabase.from("banners").delete().eq("id", id);
    if (error) throw error;

    res.json({
      success: true,
      message: "Banner berhasil dihapus",
    });
  } catch (err) {
    console.error("❌ DELETE /api/banners/:id error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});


// ================= EDIT PROFILE =================
app.put("/api/users/:id/edit-profile", async (req, res) => {
  try {
    const { id } = req.params;
    const { name, birth_date, phone, photo } = req.body; // photo = URL string dari FE

    // update user di Supabase
    const updates = {
      name,
      birth_date,
      phone,
    };

    // Jika ada photo URL, update img_profile
    if (photo) {
      updates.img_profile = photo;
    }

    const { data, error } = await supabase
      .from("users")
      .update(updates)
      .eq("id", id)
      .select();

    if (error) throw error;

    if (!data || data.length === 0) {
      return res.status(404).json({ 
        success: false, 
        message: "User tidak ditemukan" 
      });
    }

    res.json({
      success: true,
      message: "Profil berhasil diperbarui",
      data: data[0],
    });
  } catch (err) {
    console.error("❌ Edit Profile Error:", err);
    res.status(500).json({
      success: false,
      message: err.message,
    });
  }
});


// ✅ GET user by ID
app.get("/api/users/:id", async (req, res) => {
  try {
    const { id } = req.params;

    // Query ke Supabase
    const { data, error } = await supabase
      .from("users")
      .select("*")
      .eq("id", id)
      .single(); // .single() langsung ambil 1 data

    if (error) throw error;

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "User tidak ditemukan",
      });
    }

    res.json({
      success: true,
      message: "User ditemukan",
      data,
    });
  } catch (err) {
    console.error("❌ Get User Error:", err);
    res.status(500).json({
      success: false,
      message: err.message,
    });
  }
});



// ================= UPDATE USER =================
app.put("/api/users/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const { name, email, phone, birth_date, membership_level, password } = req.body;

    const updates = {};
    if (name !== undefined) updates.name = name;
    if (email !== undefined) updates.email = email;
    if (phone !== undefined) updates.phone = phone;
    if (birth_date !== undefined) updates.birth_date = birth_date;
    if (membership_level !== undefined) updates.membership_level = membership_level;
    if (password !== undefined) updates.password = password;

    const { data, error } = await supabase
      .from("users")
      .update(updates)
      .eq("id", id)
      .select();

    if (error) throw error;

    if (!data || data.length === 0) {
      return res.status(404).json({ 
        success: false, 
        message: "User tidak ditemukan" 
      });
    }

    res.json({
      success: true,
      message: "User berhasil diperbarui",
      data: data[0],
    });
  } catch (err) {
    console.error("❌ Update User Error:", err);
    res.status(500).json({
      success: false,
      message: err.message,
    });
  }
});

// ================= DELETE USER =================
app.delete("/api/users/:id", async (req, res) => {
  try {
    const { id } = req.params;

    const { data, error } = await supabase
      .from("users")
      .delete()
      .eq("id", id)
      .select();

    if (error) throw error;

    if (!data || data.length === 0) {
      return res.status(404).json({
        success: false,
        message: "User tidak ditemukan"
      });
    }

    res.json({
      success: true,
      message: "User berhasil dihapus",
      data: data[0]
    });
  } catch (err) {
    console.error("❌ Delete User Error:", err);
    res.status(500).json({
      success: false,
      message: err.message
    });
  }
});

// ================= GET USER WITH PAGINATION =================
app.get("/api/users/paginated", async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const offset = (page - 1) * limit;

    // Get total count
    const { count, error: countError } = await supabase
      .from("users")
      .select("*", { count: 'exact', head: true });

    if (countError) throw countError;

    // Get paginated data
    const { data, error } = await supabase
      .from("users")
      .select("*")
      .order("created_at", { ascending: false })
      .range(offset, offset + limit - 1);

    if (error) throw error;

    res.json({
      users: data,
      pagination: {
        page,
        limit,
        total: count || 0
      }
    });
  } catch (err) {
    console.error("❌ Get Users Error:", err);
    res.status(500).json({
      success: false,
      message: err.message
    });
  }
});



app.post("/api/banners", async (req, res) => {
  const { title, image_url, start_date, end_date } = req.body;
  const { data, error } = await supabase
    .from("banners")
    .insert([{ title, image_url, start_date, end_date }])
    .select();
  if (error) return res.status(500).json({ error: error.message });
  res.json(data[0]);
});

// ================= VOUCHERS =================
app.get("/api/vouchers", async (req, res) => {
  const { data, error } = await supabase.from("vouchers").select("*");
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

app.post("/api/vouchers", async (req, res) => {
  const { code, discount_type, discount_value, min_spend, expiry_date } = req.body;
  const { data, error } = await supabase
    .from("vouchers")
    .insert([{ code, discount_type, discount_value, min_spend, expiry_date, is_active: true }])
    .select();
  if (error) return res.status(500).json({ error: error.message });
  res.json(data[0]);
});

// ================= POS =================
app.get("/api/products", async (req, res) => {
  const { data, error } = await supabase.from("products").select("*");
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

app.post("/api/orders", async (req, res) => {
  const { user_id, items, payment_method } = req.body;
  try {
    const total = items.reduce((acc, item) => acc + item.price * item.quantity, 0);

    const { data: orderData, error: orderError } = await supabase
      .from("pos_orders")
      .insert([{ user_id, total_amount: total, payment_method, status: "paid" }])
      .select();

    if (orderError) throw orderError;
    const order = orderData[0];

    for (let item of items) {
      await supabase.from("pos_order_items").insert([
        {
          order_id: order.id,
          product_id: item.product_id,
          quantity: item.quantity,
          price: item.price,
          subtotal: item.price * item.quantity,
        },
      ]);

      await supabase
        .from("products")
        .update({ stock: item.stock - item.quantity })
        .eq("id", item.product_id);
    }

    if (user_id) {
      const pointsEarned = Math.floor(total / 10000);
      await supabase.rpc("increment_user_points", { uid: user_id, points: pointsEarned });
    }

    res.json({ success: true, data: order });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});




// ================= TRANSACTIONS (NEW POS) =================

// Get all transactions with filters
app.get("/api/transactions", async (req, res) => {
  try {
    const { status_bayar, cabang_id, service_type, start_date, end_date } = req.query;
    
    let query = supabase
      .from("transactions")
      .select(`
        *,
        transaction_items (
          id,
          inventory_id,
          item_name,
          item_type,
          quantity,
          unit_price,
          subtotal
        )
      `)
      .order("created_at", { ascending: false });

    if (status_bayar !== undefined) {
      query = query.eq("status_bayar", status_bayar === 'true');
    }
    if (cabang_id) query = query.eq("cabang_id", cabang_id);
    if (service_type) query = query.eq("service_type", service_type);
    if (start_date) query = query.gte("created_at", start_date);
    if (end_date) query = query.lte("created_at", end_date);

    const { data, error } = await query;
    if (error) throw error;

    res.json({ success: true, data });
  } catch (err) {
    console.error("❌ Get Transactions Error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// Get transaction by ID
app.get("/api/transactions/:id", async (req, res) => {
  try {
    const { id } = req.params;
    
    const { data, error } = await supabase
      .from("transactions")
      .select(`
        *,
        transaction_items (*)
      `)
      .eq("id", id)
      .single();

    if (error) throw error;
    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Transaksi tidak ditemukan"
      });
    }

    res.json({ success: true, data });
  } catch (err) {
    console.error("❌ Get Transaction Error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// Create new transaction
/**
 * 🔥 CREATE TRANSACTION (Cafe / Barber)
 * Support:
 * - inventory_items (Cafe)
 * - pricelist_barber (Barber)
 * - outlet (bukan cabang)
 */

/**
 * 🎯 Calculate points based on membership level
 */
// ========================================
// 📝 PERBAIKAN DI BACKEND
// ========================================

app.post("/api/transactions", async (req, res) => {
  try {
    const {
      user_id, // Bisa null
      user_qr_code, // ⬅️ INI YANG PENTING
      outlet_id,
      service_type,
      capster_id,
      items,
      metode_serving,
      no_meja,
      metode_bayar,
      notes,
    } = req.body;

    console.log('🔍 === TRANSACTION REQUEST ===');
    console.log('user_id from request:', user_id);
    console.log('user_qr_code from request:', user_qr_code);

    // 🔹 Validasi input dasar
    if (!outlet_id || !items || items.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Outlet dan items wajib diisi",
      });
    }

    // 🎯 AMBIL USER DATA DARI QR CODE (JIKA ADA)
    let finalUserId = user_id;
    let userMembershipLevel = "Non-Member";
    
    if (user_qr_code) {
      console.log('🔍 Mencari user dengan QR code:', user_qr_code);
      
      const { data: userData, error: userError } = await supabase
        .from("users")
        .select("id, membership_level, point_wallet")
        .eq("qr_code", user_qr_code)
        .maybeSingle();

      console.log('📊 User data from QR:', userData);
      console.log('❌ User error:', userError);

      if (userData) {
        finalUserId = userData.id; // ⬅️ DAPAT USER ID DARI QR
        userMembershipLevel = userData.membership_level || "Non-Member";
        console.log('✅ User found! ID:', finalUserId, 'Level:', userMembershipLevel);
      } else {
        console.log('⚠️ User tidak ditemukan dengan QR code:', user_qr_code);
      }
    } else {
      console.log('⚠️ Tidak ada QR code, transaksi tanpa member');
    }

    // 🔹 Ambil data outlet
    const { data: outlet, error: outletError } = await supabase
      .from("outlet")
      .select("id, name")
      .eq("id", outlet_id)
      .maybeSingle();

    if (outletError) throw outletError;
    if (!outlet) {
      return res.status(404).json({
        success: false,
        message: "Outlet tidak ditemukan"
      });
    }

    // 🔹 Ambil data capster (jika ada)
    let capsterData = null;
    if (capster_id) {
      const { data: capster } = await supabase
        .from("capster")
        .select("id, name")
        .eq("id", capster_id)
        .maybeSingle();
      capsterData = capster;
    }

    // 🔹 Hitung subtotal & validasi item
    let subtotal = 0;
    const validatedItems = [];
    const hasBarber = items.some(item => item.type === "Barber");
    const hasCafe = items.some(item => item.type === "Cafe");

    let finalServiceType = service_type;
    if (hasBarber && hasCafe) {
      finalServiceType = "Mixed";
    } else if (hasBarber) {
      finalServiceType = "Barber";
    } else {
      finalServiceType = "Cafe";
    }

    if (hasBarber && !capster_id) {
      return res.status(400).json({
        success: false,
        message: "Capster wajib dipilih jika ada layanan Barber",
      });
    }

    for (const item of items) {
      let itemData = null;
      let itemType = item.type || item.item_type;
      
      if (!itemType) {
        const { data: barberCheck } = await supabase
          .from("pricelist_barber")
          .select("id")
          .eq("id", item.inventory_id)
          .maybeSingle();
        
        if (barberCheck) {
          itemType = "Barber";
        } else {
          itemType = "Cafe";
        }
      }

      if (itemType === "Barber") {
        const { data: barberItem, error: barberError } = await supabase
          .from("pricelist_barber")
          .select("id, service_name, price")
          .eq("id", item.inventory_id)
          .maybeSingle();

        if (barberError || !barberItem) {
          throw new Error(`Item barber id ${item.inventory_id} tidak ditemukan`);
        }

        itemData = {
          id: barberItem.id,
          name: barberItem.service_name,
          harga: barberItem.price,
          type: "Barber",
        };
      } else if (itemType === "Cafe") {
        const { data: invItem, error: invError } = await supabase
          .from("inventory_items")
          .select("id, name, harga")
          .eq("id", item.inventory_id)
          .maybeSingle();

        if (invError || !invItem) {
          throw new Error(`Item cafe id ${item.inventory_id} tidak ditemukan`);
        }

        itemData = {
          id: invItem.id,
          name: invItem.name,
          harga: invItem.harga,
          type: "Cafe",
        };
      }

      const itemSubtotal = itemData.harga * item.quantity;
      subtotal += itemSubtotal;

      validatedItems.push({
        inventory_id: itemData.id,
        item_name: itemData.name,
        item_type: itemData.type,
        quantity: item.quantity,
        unit_price: itemData.harga,
        subtotal: itemSubtotal,
      });
    }

    const discount_percentage = 0;
    const discount_amount = 0;
    const total_amount = subtotal - discount_amount;

    // 🔹 Insert ke transactions
    const { data: transaction, error: trxError } = await supabase
      .from("transactions")
      .insert([
        {
          user_id: finalUserId || null, // ⬅️ PAKAI finalUserId
          user_qr_code: user_qr_code || null,
          user_membership_level: userMembershipLevel,
          outlet_id,
          outlet_name: outlet?.name || null,
          service_type: finalServiceType,
          capster_id: capsterData?.id || null,
          capster_name: capsterData?.name || null,
          metode_serving: metode_serving || "Dine In",
          no_meja: no_meja || "N/A",
          metode_bayar,
          subtotal,
          discount_percentage,
          discount_amount,
          total_amount,
          status_bayar: true,
          payment_id: metode_bayar !== "Cash" ? `PAY-${Date.now()}` : null,
          notes,
        },
      ])
      .select()
      .maybeSingle();

    if (trxError) {
      console.error("❌ Transaction insert error:", trxError);
      throw trxError;
    }

    // 🔹 Insert ke transaction_items
    const itemsWithTrx = validatedItems.map((it) => ({
      ...it,
      transaction_id: transaction.id,
    }));

    const { error: itemsError } = await supabase
      .from("transaction_items")
      .insert(itemsWithTrx);

    if (itemsError) {
      console.error("❌ Transaction items insert error:", itemsError);
      throw itemsError;
    }

    // 🎯 ADD POINTS - PAKAI finalUserId
    console.log('🎯 === CHECKING FOR POINTS ===');
    console.log('finalUserId:', finalUserId);
    console.log('transaction:', transaction);
    console.log('userMembershipLevel:', userMembershipLevel);
    
    if (finalUserId && transaction) {
      const pointsEarned = calculatePoints(total_amount, userMembershipLevel);
      
      console.log('💰 Points calculated:', pointsEarned);
      
      if (pointsEarned > 0) {
        console.log('🚀 Calling addPointsToUser...');
        const pointsAdded = await addPointsToUser(finalUserId, pointsEarned, transaction.id);
        
        if (pointsAdded) {
          console.log(`✅ Successfully added ${pointsEarned} points to user ${finalUserId}`);
        } else {
          console.error('❌ Failed to add points');
        }
      } else {
        console.log('⚠️ No points to add (amount too low)');
      }
    } else {
      console.log('⚠️ No points added - Reason:');
      console.log('  - finalUserId:', finalUserId);
      console.log('  - transaction:', transaction);
    }

    // 🔹 Ambil data lengkap
    const { data: fullTrx } = await supabase
      .from("transactions")
      .select("*, transaction_items(*)")
      .eq("id", transaction.id)
      .maybeSingle();

    res.json({
      success: true,
      message: "Transaksi berhasil dibuat",
      data: fullTrx,
    });
  } catch (err) {
    console.error("❌ Create Transaction Error:", err);
    res.status(500).json({ 
      success: false, 
      message: err.message || "Internal Server Error" 
    });
  }
});

// ========================================
// 📊 CALCULATE POINTS FUNCTION
// ========================================
function calculatePoints(totalAmount, membershipLevel) {
  const baseAmount = 10000;
  
  if (membershipLevel === 'Non-Member') {
    return Math.floor(totalAmount / baseAmount);
  } else {
    return Math.floor(totalAmount / baseAmount) * 2;
  }
}

// ========================================
// 🎯 ADD POINTS TO USER
// ========================================
async function addPointsToUser(userId, points, transactionId) {
  console.log('🎯 === START ADD POINTS ===');
  console.log('User ID:', userId);
  console.log('Points to add:', points);
  console.log('Transaction ID:', transactionId);
  
  try {
    const { data: userData, error: getUserError } = await supabase
      .from("users")
      .select("id, name, point_wallet, membership_level")
      .eq("id", userId)
      .single();

    console.log('📊 User data:', userData);

    if (getUserError) {
      console.error('❌ Failed to get user:', getUserError);
      throw getUserError;
    }

    if (!userData) {
      console.error('❌ User not found');
      throw new Error('User not found');
    }

    const currentPoints = userData.point_wallet || 0;
    const newPoints = currentPoints + points;

    console.log('💰 Current points:', currentPoints);
    console.log('💰 New points:', newPoints);

    const { data: updateData, error: updateError } = await supabase
      .from("users")
      .update({ point_wallet: newPoints })
      .eq("id", userId)
      .select();

    console.log('✅ Update result:', updateData);

    if (updateError) {
      console.error('❌ Failed to update points:', updateError);
      throw updateError;
    }

    const { data: historyData, error: historyError } = await supabase
      .from("point_transactions")
      .insert([{
        user_id: userId,
        title: `Transaksi #${transactionId}`,
        type: 'add',
        amount: points
      }])
      .select();

    console.log('📝 History insert result:', historyData);

    if (historyError) {
      console.error('⚠️ Warning: Failed to save point history:', historyError);
    }

    console.log(`✅ Successfully added ${points} points to ${userData.name}`);
    console.log('🎯 === END ADD POINTS ===');
    return true;
  } catch (error) {
    console.error('❌❌❌ CRITICAL ERROR in addPointsToUser:', error);
    console.log('🎯 === END ADD POINTS (WITH ERROR) ===');
    return false;
  }
}



// Update transaction (for payment completion)
app.put("/api/transactions/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const {
      status_bayar,
      payment_amount,
      change_amount,
      payment_id
    } = req.body;

    const updates = {};
    
    if (status_bayar !== undefined) {
      updates.status_bayar = status_bayar;
      if (status_bayar) {
        updates.paid_at = new Date().toISOString();
      }
    }
    
    if (payment_amount !== undefined) updates.payment_amount = payment_amount;
    if (change_amount !== undefined) updates.change_amount = change_amount;
    if (payment_id !== undefined) updates.payment_id = payment_id;

    const { data, error } = await supabase
      .from("transactions")
      .update(updates)
      .eq("id", id)
      .select(`
        *,
        transaction_items (*)
      `)
      .single();

    if (error) throw error;

    res.json({
      success: true,
      message: "Transaksi berhasil diperbarui",
      data
    });

  } catch (err) {
    console.error("❌ Update Transaction Error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});


// PUT - Update inventory item
app.put("/api/inventory/:id", async (req, res) => {
  const { id } = req.params;
  const { name, unit, stock, minimum_stock } = req.body;
  
  const { data, error } = await supabase
    .from("inventory_items")
    .update({ name, unit, stock, minimum_stock })
    .eq("id", id)
    .select();
    
  if (error) return res.status(500).json({ error: error.message });
  res.json(data[0]);
});

// DELETE - Delete inventory item
app.delete("/api/inventory/:id", async (req, res) => {
  const { id } = req.params;
  
  const { error } = await supabase
    .from("inventory_items")
    .delete()
    .eq("id", id);
    
  if (error) return res.status(500).json({ error: error.message });
  res.json({ success: true, message: "Item deleted" });
});


// Get user by QR code (already exists, just reference)
app.get("/api/users/qrcode/:qr_code", async (req, res) => {
  try {
    const { qr_code } = req.params;
    const { data, error } = await supabase
      .from("users")
      .select("*")
      .eq("qr_code", qr_code)
      .single();
    
    if (error) throw error;
    if (!data) {
      return res.status(404).json({
        success: false,
        message: "User dengan QR Code tersebut tidak ditemukan",
      });
    }
    
    res.json({
      success: true,
      message: "User ditemukan",
      data,
    });
  } catch (err) {
    console.error("❌ Error get user by QR code:", err);
    res.status(500).json({
      success: false,
      message: err.message,
    });
  }
});


// ================= INVENTORY =================
app.get("/api/inventory", async (req, res) => {
  const { data, error } = await supabase.from("inventory_items").select("*");
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

app.post("/api/inventory", async (req, res) => {
  const { name, unit, stock, minimum_stock } = req.body;
  const { data, error } = await supabase
    .from("inventory_items")
    .insert([{ name, unit, stock, minimum_stock }])
    .select();
  if (error) return res.status(500).json({ error: error.message });
  res.json(data[0]);
});

app.post("/api/inventory/:id/logs", async (req, res) => {
  const { id } = req.params;
  const { change_qty, type, note } = req.body;

  await supabase.from("inventory_logs").insert([{ inventory_id: id, change_qty, type, note }]);

  if (type === "in") {
    await supabase.rpc("adjust_inventory", { iid: id, qty: change_qty });
  } else if (type === "out") {
    await supabase.rpc("adjust_inventory", { iid: id, qty: -change_qty });
  }

  res.json({ success: true, message: "Inventory updated" });
});


// Create Tripay Transaction for Membership
app.post("/api/tripay/create-transaction", async (req, res) => {
  try {
    const { method, amount, customer_name, customer_email, customer_phone, order_items } = req.body;

    // Validasi input
    if (!method || !amount || !customer_name || !customer_email || !customer_phone) {
      return res.status(400).json({
        success: false,
        message: "Data tidak lengkap"
      });
    }

    // Generate merchant reference
    const merchantRef = `MBR-${Date.now()}`;

    // Tripay API Configuration
    const apiKey = process.env.TRIPAY_API_KEY;
    const privateKey = process.env.TRIPAY_PRIVATE_KEY;
    const merchantCode = process.env.TRIPAY_MERCHANT_CODE;
    
    // Generate signature
    const signatureString = `${merchantCode}${merchantRef}${amount}`;
    const signature = crypto
      .createHmac('sha256', privateKey)
      .update(signatureString)
      .digest('hex');

    // Prepare Tripay request body
    const tripayData = {
      method: method,
      merchant_ref: merchantRef,
      amount: amount,
      customer_name: customer_name,
      customer_email: customer_email,
      customer_phone: customer_phone,
      order_items: order_items || [
        {
          name: "Membership Registration Fee",
          price: amount,
          quantity: 1
        }
      ],
      return_url: `${process.env.APP_URL || 'http://localhost:3000'}/payment/success`,
      expired_time: Math.floor(Date.now() / 1000) + (24 * 60 * 60), // 24 jam
      signature: signature
    };

    // Call Tripay API
    const tripayResponse = await fetch('https://tripay.co.id/api/transaction/create', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(tripayData)
    });

    const tripayResult = await tripayResponse.json();

    if (tripayResult.success) {
      // Simpan transaksi ke database
      const { data, error } = await supabase
        .from("membership_transactions")
        .insert([
          {
            reference: tripayResult.data.reference,
            merchant_ref: merchantRef,
            payment_method: method,
            amount: amount,
            customer_name: customer_name,
            customer_email: customer_email,
            customer_phone: customer_phone,
            status: 'UNPAID',
            checkout_url: tripayResult.data.checkout_url
          }
        ])
        .select();

      if (error) throw error;

      res.json({
        success: true,
        data: {
          reference: tripayResult.data.reference,
          checkout_url: tripayResult.data.checkout_url,
          expired_time: tripayResult.data.expired_time
        }
      });
    } else {
      res.status(400).json({
        success: false,
        message: tripayResult.message || "Gagal membuat transaksi"
      });
    }

  } catch (err) {
    console.error("❌ Tripay Create Transaction Error:", err);
    res.status(500).json({ 
      success: false, 
      message: err.message 
    });
  }
});

// Check Tripay Payment Status
app.get("/api/tripay/status/:reference", async (req, res) => {
  try {
    const { reference } = req.params;

    const apiKey = process.env.TRIPAY_API_KEY;

    // Call Tripay API to check status
    const tripayResponse = await fetch(`https://tripay.co.id/api/transaction/detail?reference=${reference}`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${apiKey}`
      }
    });

    const tripayResult = await tripayResponse.json();

    if (tripayResult.success) {
      // Update status di database
      await supabase
        .from("membership_transactions")
        .update({ 
          status: tripayResult.data.status,
          paid_at: tripayResult.data.paid_at || null
        })
        .eq("reference", reference);

      res.json({
        success: true,
        data: {
          reference: tripayResult.data.reference,
          status: tripayResult.data.status,
          amount: tripayResult.data.amount,
          paid_at: tripayResult.data.paid_at
        }
      });
    } else {
      res.status(400).json({
        success: false,
        message: "Gagal mengecek status pembayaran"
      });
    }

  } catch (err) {
    console.error("❌ Check Status Error:", err);
    res.status(500).json({ 
      success: false, 
      message: err.message 
    });
  }
});

// Upgrade Membership (setelah pembayaran berhasil)
app.post("/api/upgrade-membership", async (req, res) => {
  try {
    const { user_id, phone, payment_reference } = req.body;

    if (!user_id && !phone) {
      return res.status(400).json({
        success: false,
        message: "user_id atau phone harus disertakan"
      });
    }

    // Cek apakah pembayaran sudah PAID
    if (payment_reference) {
      const { data: transaction } = await supabase
        .from("membership_transactions")
        .select("*")
        .eq("reference", payment_reference)
        .single();

      if (!transaction || transaction.status !== 'PAID') {
        return res.status(400).json({
          success: false,
          message: "Pembayaran belum selesai atau tidak ditemukan"
        });
      }
    }

    // Update membership level user
    let query = supabase
      .from("users")
      .update({ 
        membership_level: "Silver",
        membership_upgraded_at: new Date().toISOString()
      });

    if (user_id) {
      query = query.eq("id", user_id);
    } else {
      query = query.eq("phone", phone);
    }

    const { data, error } = await query.select();

    if (error) throw error;

    if (!data || data.length === 0) {
      return res.status(404).json({
        success: false,
        message: "User tidak ditemukan"
      });
    }

    res.json({
      success: true,
      message: "Membership berhasil diupgrade ke Silver",
      data: data[0]
    });

  } catch (err) {
    console.error("❌ Upgrade Membership Error:", err);
    res.status(500).json({ 
      success: false, 
      message: err.message 
    });
  }
});

// ================= REWARDS =================

// ================= BARBER REWARDS =================

// ====================== BARBER REWARDS ======================


// ================= MEMBERSHIP CONFIG =================

// ✅ GET all membership configs
app.get("/api/membership-config", async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("membership_config")
      .select("*")
      .order("id", { ascending: true });

    if (error) throw error;
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ GET single config by key
app.get("/api/membership-config/:key", async (req, res) => {
  try {
    const { key } = req.params;

    const { data, error } = await supabase
      .from("membership_config")
      .select("*")
      .eq("config_key", key)
      .single();

    if (error) throw error;
    res.json({ success: true, data });
  } catch (err) {
    res.status(404).json({ success: false, message: "Config tidak ditemukan" });
  }
});

// ✅ UPDATE config by key
app.put("/api/membership-config/:key", async (req, res) => {
  try {
    const { key } = req.params;
    const { config_value, description } = req.body;

    if (config_value === undefined) {
      return res.status(400).json({
        success: false,
        message: "config_value wajib diisi"
      });
    }

    const updates = {
      config_value,
      updated_at: new Date().toISOString()
    };

    if (description !== undefined) {
      updates.description = description;
    }

    const { data, error } = await supabase
      .from("membership_config")
      .update(updates)
      .eq("config_key", key)
      .select();

    if (error) throw error;
    
    if (!data || data.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Config tidak ditemukan"
      });
    }

    res.json({
      success: true,
      message: "Konfigurasi berhasil diperbarui",
      data: data[0]
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ CREATE new config (opsional, jika perlu menambah config baru)
app.post("/api/membership-config", async (req, res) => {
  try {
    const { config_key, config_value, description } = req.body;

    if (!config_key || config_value === undefined) {
      return res.status(400).json({
        success: false,
        message: "config_key dan config_value wajib diisi"
      });
    }

    const { data, error } = await supabase
      .from("membership_config")
      .insert([
        {
          config_key,
          config_value,
          description
        }
      ])
      .select();

    if (error) throw error;

    res.json({
      success: true,
      message: "Konfigurasi berhasil ditambahkan",
      data: data[0]
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ DELETE config (opsional)
app.delete("/api/membership-config/:key", async (req, res) => {
  try {
    const { key } = req.params;

    const { error } = await supabase
      .from("membership_config")
      .delete()
      .eq("config_key", key);

    if (error) throw error;

    res.json({
      success: true,
      message: `Config dengan key ${key} berhasil dihapus`
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ Helper: Get config value by key (untuk digunakan internal)
async function getConfigValue(key) {
  const { data, error } = await supabase
    .from("membership_config")
    .select("config_value")
    .eq("config_key", key)
    .single();

  if (error) return null;
  return data?.config_value || null;
}

// ✅ Get discount by membership level
app.get("/api/membership-discount/:level", async (req, res) => {
  try {
    const { level } = req.params;
    const configKey = `discount_${level.toLowerCase()}`;

    const discount = await getConfigValue(configKey);

    if (discount === null) {
      return res.status(404).json({
        success: false,
        message: "Discount config tidak ditemukan"
      });
    }

    res.json({
      success: true,
      membership_level: level,
      discount_percentage: discount
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});


// ✅ GET all barber rewards
app.get("/api/rewards/barber", async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("barber_rewards")
      .select("*")
      .order("id", { ascending: true });

    if (error) throw error;
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ✅ POST create new barber reward
app.post("/api/rewards/barber", async (req, res) => {
  try {
    const { name, category, description, points, image_url, valid_from, valid_until, redeemed } =
      req.body;

    if (!name || !category || !points) {
      return res
        .status(400)
        .json({ success: false, message: "name, category, dan points wajib diisi" });
    }

    const { data, error } = await supabase
      .from("barber_rewards")
      .insert([
        {
          name,
          category,
          description,
          points,
          image_url,
          valid_from,
          valid_until,
          redeemed: redeemed ?? false,
        },
      ])
      .select();

    if (error) throw error;
    res.json({ success: true, message: "Reward berhasil ditambahkan", data: data[0] });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ✅ PUT update barber reward
app.put("/api/rewards/barber/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const updates = req.body;

    const { data, error } = await supabase
      .from("barber_rewards")
      .update(updates)
      .eq("id", id)
      .select();

    if (error) throw error;
    if (!data.length)
      return res.status(404).json({ success: false, message: "Reward tidak ditemukan" });

    res.json({ success: true, message: "Reward berhasil diperbarui", data: data[0] });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ✅ DELETE barber reward
app.delete("/api/rewards/barber/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const { error } = await supabase.from("barber_rewards").delete().eq("id", id);

    if (error) throw error;
    res.json({ success: true, message: `Reward dengan ID ${id} berhasil dihapus` });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});





// Get User's Redeemed Rewards



// Hapus endpoint /api/redeem-reward yang pertama (yang pakai tabel rewards)
// Gunakan yang kedua tapi perbaiki

app.post("/api/redeem-reward", async (req, res) => {
  try {
    const { user_id, reward_id, points } = req.body;

    // Ambil user data
    const { data: userData, error: userError } = await supabase
      .from("users")
      .select("*")
      .eq("id", user_id)
      .single();

    if (userError) throw userError;
    if (!userData) return res.status(404).json({ success: false, message: "User not found" });

    // Ambil reward data dari barber_rewards
    const { data: rewardData, error: rewardError } = await supabase
      .from("barber_rewards")
      .select("*")
      .eq("id", reward_id)
      .single();

    if (rewardError) throw rewardError;
    if (!rewardData) return res.status(404).json({ success: false, message: "Reward not found" });

    if (userData.point_wallet < points) {
      return res.status(400).json({ success: false, message: "Poin tidak cukup" });
    }

    // Generate voucher code
    const voucherCode = `BARBER-${Date.now()}-${Math.random().toString(36).substr(2, 6).toUpperCase()}`;

    // Simpan ke redeemed_rewards
    const { data: redeemedData, error: redeemError } = await supabase
      .from("redeemed_rewards")
      .insert([
        {
          user_id,
          reward_id,
          voucher_code: voucherCode,
          points_spent: points
        }
      ])
      .select();

    if (redeemError) throw redeemError;

    // Kurangi poin user
    const { error: updateError } = await supabase
      .from("users")
      .update({ point_wallet: userData.point_wallet - points })
      .eq("id", user_id);

    if (updateError) throw updateError;

    // Response voucher
    const voucher = {
      ...rewardData,
      code: voucherCode,
      voucher_code: voucherCode
    };

    res.json({ success: true, voucher });
  } catch (err) {
    console.error("❌ Redeem Error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// Perbaiki endpoint user-redeemed-rewards
app.get("/api/user-redeemed-rewards/:user_id", async (req, res) => {
  try {
    const { user_id } = req.params;
    
    const { data, error } = await supabase
      .from("redeemed_rewards")
      .select("*")
      .eq("user_id", user_id)
      .order("redeemed_at", { ascending: false });
    
    if (error) throw error;
    
    res.json(data || []);
  } catch (err) {
    console.error("❌ Error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ====================== REDEEMED REWARDS (BARBER) ======================

// ✅ GET semua redeemed rewards
app.get("/api/redeemed-rewards", async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("redeemed_rewards")
      .select("*")
      .order("redeemed_at", { ascending: false });

    if (error) throw error;
    res.json({ success: true, data: data || [] });
  } catch (err) {
    console.error("❌ Error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});


app.put("/api/users/:id/points/add", async (req, res) => {
  try {
    const { id } = req.params;
    const { points, title } = req.body;

    // Validasi input
    if (!points || points <= 0) {
      return res.status(400).json({
        success: false,
        message: "Jumlah poin yang ditambahkan harus lebih dari 0",
      });
    }
    if (!title || title.trim() === "") {
      return res.status(400).json({
        success: false,
        message: "Title transaksi wajib diisi",
      });
    }

    // Ambil data user
    const { data: userData, error: userError } = await supabase
      .from("users")
      .select("id, name, point_wallet")
      .eq("id", id)
      .single();

    if (userError || !userData) {
      return res.status(404).json({
        success: false,
        message: "User tidak ditemukan",
      });
    }

    // Hitung total poin baru
    const newPoints = userData.point_wallet + points;

    // Update poin user
    const { data: updatedUser, error: updateError } = await supabase
      .from("users")
      .update({ point_wallet: newPoints })
      .eq("id", id)
      .select();

    if (updateError) throw updateError;

    // Simpan riwayat transaksi
    const { error: historyError } = await supabase.from("point_transactions").insert([
      {
        user_id: id,
        title,
        type: "add",
        amount: points,
      },
    ]);

    if (historyError) throw historyError;

    res.json({
      success: true,
      message: `Poin berhasil ditambahkan sebanyak ${points}`,
      data: updatedUser[0],
    });
  } catch (err) {
    console.error("❌ Error add points:", err);
    res.status(500).json({
      success: false,
      message: err.message,
    });
  }
});


app.get("/api/users/:id/points/history", async (req, res) => {
  try {
    const { id } = req.params;

    const { data, error } = await supabase
      .from("point_transactions")
      .select("*")
      .eq("user_id", id)
      .order("created_at", { ascending: false });

    if (error) throw error;

    res.json({
      success: true,
      message: "Riwayat poin ditemukan",
      data,
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      message: err.message,
    });
  }
});

// ✅ POST tambah redeemed reward baru
app.post("/api/redeemed-rewards", async (req, res) => {
  try {
    const { user_id, reward_id, name, category, points, redeemed_at } = req.body;

    if (!user_id || !reward_id || !points) {
      return res
        .status(400)
        .json({ success: false, message: "user_id, reward_id, dan points wajib diisi" });
    }

    const { data, error } = await supabase
      .from("redeemed_rewards")
      .insert([
        {
          user_id,
          reward_id,
          name,
          category,
          points,
          redeemed_at: redeemed_at || new Date().toISOString(),
        },
      ])
      .select();

    if (error) throw error;
    res.json({ success: true, message: "Redeem berhasil ditambahkan", data: data[0] });
  } catch (err) {
    console.error("❌ Error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ PUT update redeemed reward (misalnya ubah status)
app.put("/api/redeemed-rewards/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const updates = req.body;

    const { data, error } = await supabase
      .from("redeemed_rewards")
      .update(updates)
      .eq("id", id)
      .select();

    if (error) throw error;
    if (!data.length)
      return res.status(404).json({ success: false, message: "Data tidak ditemukan" });

    res.json({ success: true, message: "Redeem berhasil diperbarui", data: data[0] });
  } catch (err) {
    console.error("❌ Error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ DELETE redeemed reward
app.delete("/api/redeemed-rewards/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const { error } = await supabase.from("redeemed_rewards").delete().eq("id", id);

    if (error) throw error;
    res.json({ success: true, message: `Redeemed reward dengan ID ${id} berhasil dihapus` });
  } catch (err) {
    console.error("❌ Error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});


// ====================== UPDATE USED (BARBER REWARDS) ======================
app.put("/api/redeemed-rewards/:id/used", async (req, res) => {
  try {
    const { id } = req.params;
    const { used } = req.body; // expected true / false

    if (typeof used !== "boolean") {
      return res.status(400).json({
        success: false,
        message: "Field 'used' harus bertipe boolean (true/false)",
      });
    }

    const { data, error } = await supabase
      .from("redeemed_rewards")
      .update({ used })
      .eq("id", id)
      .select();

    if (error) throw error;
    if (!data || data.length === 0)
      return res.status(404).json({ success: false, message: "Data tidak ditemukan" });

    res.json({
      success: true,
      message: `Status 'used' berhasil diubah menjadi ${used}`,
      data: data[0],
    });
  } catch (err) {
    console.error("❌ Error updating 'used':", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// GET - Cek voucher berdasarkan kode
app.get("/api/redeemed-rewards/check/:voucher_code", async (req, res) => {
  try {
    const { voucher_code } = req.params;

    // Cek di barber rewards
    const { data, error } = await supabase
      .from("redeemed_rewards")
      .select("*, users(name, email, phone)")
      .eq("voucher_code", voucher_code)
      .single();

    if (error && error.code === 'PGRST116') {
      // Jika tidak ditemukan di barber, cek di cafe
      const { data: cafeData, error: cafeError } = await supabase
        .from("redeemed_cafe_rewards")
        .select("*, users(name, email, phone)")
        .eq("voucher_code", voucher_code)
        .single();

      if (cafeError) {
        return res.status(404).json({
          success: false,
          message: "Voucher tidak ditemukan"
        });
      }

      return res.json({
        success: true,
        data: cafeData,
        type: 'cafe'
      });
    }

    if (error) throw error;

    res.json({
      success: true,
      data: data,
      type: 'barber'
    });
  } catch (err) {
    console.error("❌ Error checking voucher:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});



// ================= CAFE REWARDS =================

// Get all cafe rewards
app.get("/api/rewards/cafe", async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("cafe_rewards")
      .select("*")
      .order("id", { ascending: true });

    if (error) throw error;

    res.json(data);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Redeem cafe reward
app.post("/api/redeem-cafe-reward", async (req, res) => {
  try {
    const { user_id, reward_id, points } = req.body;

    // Ambil user data
    const { data: userData, error: userError } = await supabase
      .from("users")
      .select("*")
      .eq("id", user_id)
      .single();

    if (userError) throw userError;
    if (!userData) return res.status(404).json({ success: false, message: "User not found" });

    // Ambil reward data dari cafe_rewards
    const { data: rewardData, error: rewardError } = await supabase
      .from("cafe_rewards")
      .select("*")
      .eq("id", reward_id)
      .single();

    if (rewardError) throw rewardError;
    if (!rewardData) return res.status(404).json({ success: false, message: "Reward not found" });

    if (userData.point_wallet < points) {
      return res.status(400).json({ success: false, message: "Poin tidak cukup" });
    }

    // Generate voucher code
    const voucherCode = `CAFE-${Date.now()}-${Math.random().toString(36).substr(2, 6).toUpperCase()}`;

    // Simpan ke redeemed_cafe_rewards
    const { data: redeemedData, error: redeemError } = await supabase
      .from("redeemed_cafe_rewards")
      .insert([
        {
          user_id,
          reward_id,
          voucher_code: voucherCode,
          points_spent: points
        }
      ])
      .select();

    if (redeemError) throw redeemError;

    // Kurangi poin user
    const { error: updateError } = await supabase
      .from("users")
      .update({ point_wallet: userData.point_wallet - points })
      .eq("id", user_id);

    if (updateError) throw updateError;

    // Response voucher
    const voucher = {
      ...rewardData,
      code: voucherCode,
      voucher_code: voucherCode
    };

    res.json({ success: true, voucher });
  } catch (err) {
    console.error("❌ Redeem Cafe Error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// Get User's Redeemed Cafe Rewards
// ====================== REDEEMED CAFE REWARDS ======================

// ✅ GET semua redeemed cafe rewards
app.get("/api/redeemed-cafe-rewards", async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("redeemed_cafe_rewards")
      .select("*")
      .order("redeemed_at", { ascending: false });

    if (error) throw error;
    res.json({ success: true, data: data || [] });
  } catch (err) {
    console.error("❌ Error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ POST tambah redeemed cafe reward
app.post("/api/redeemed-cafe-rewards", async (req, res) => {
  try {
    const { user_id, reward_id, name, category, points, redeemed_at } = req.body;

    if (!user_id || !reward_id || !points) {
      return res
        .status(400)
        .json({ success: false, message: "user_id, reward_id, dan points wajib diisi" });
    }

    const { data, error } = await supabase
      .from("redeemed_cafe_rewards")
      .insert([
        {
          user_id,
          reward_id,
          name,
          category,
          points,
          redeemed_at: redeemed_at || new Date().toISOString(),
        },
      ])
      .select();

    if (error) throw error;
    res.json({ success: true, message: "Redeem cafe reward berhasil ditambahkan", data: data[0] });
  } catch (err) {
    console.error("❌ Error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ PUT update redeemed cafe reward
app.put("/api/redeemed-cafe-rewards/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const updates = req.body;

    const { data, error } = await supabase
      .from("redeemed_cafe_rewards")
      .update(updates)
      .eq("id", id)
      .select();

    if (error) throw error;
    if (!data.length)
      return res.status(404).json({ success: false, message: "Data tidak ditemukan" });

    res.json({ success: true, message: "Redeem cafe reward berhasil diperbarui", data: data[0] });
  } catch (err) {
    console.error("❌ Error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ DELETE redeemed cafe reward
app.delete("/api/redeemed-cafe-rewards/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const { error } = await supabase.from("redeemed_cafe_rewards").delete().eq("id", id);

    if (error) throw error;
    res.json({ success: true, message: `Redeemed cafe reward dengan ID ${id} berhasil dihapus` });
  } catch (err) {
    console.error("❌ Error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});


// Get redeem history per user
app.get("/api/redeem-history/:user_id", async (req, res) => {
  try {
    const { user_id } = req.params;

    const { data, error } = await supabase
      .from("redeem_history")
      .select(`
        *,
        barber_rewards (
          name,
          image_url,
          points,
          category
        )
      `)
      .eq("user_id", user_id)
      .order("redeemed_at", { ascending: false });

    if (error) throw error;

    res.json(data);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});



// ============================================================
// 🧔 CAPSTER CRUD
// ============================================================

// ============================================================
// 🧔 CAPSTER API (UPDATED WITH OUTLET RELATION)
// ============================================================

// ✅ Get all capsters
app.get("/api/capsters", async (req, res) => {
  try {
    const { outlet_id, is_active } = req.query;
    
    let query = supabase.from("capster").select("*");
    
    if (is_active !== undefined) {
      query = query.eq("is_active", is_active === 'true');
    }
    
    query = query.order("rating", { ascending: false });
    
    const { data, error } = await query;
    if (error) throw error;
    
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ Get capsters by outlet
app.get("/api/capsters/by-outlet/:outlet_id", async (req, res) => {
  try {
    const { outlet_id } = req.params;
    
    const { data, error } = await supabase
      .from("capster_outlet")
      .select(`
        capster_id,
        is_active,
        capster (
          id,
          name,
          phone,
          specialization,
          experience_years,
          rating,
          photo_url,
          is_active
        )
      `)
      .eq("outlet_id", outlet_id)
      .eq("is_active", true)
      .eq("capster.is_active", true);
    
    if (error) throw error;
    
    // Transform data
    const capsters = data.map(item => ({
      ...item.capster,
      active_at_outlet: item.is_active
    }));
    
    res.json({ success: true, data: capsters });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ Get single capster by ID
app.get("/api/capsters/:id", async (req, res) => {
  try {
    const { id } = req.params;

    const { data, error } = await supabase
      .from("capster")
      .select(`
        *,
        capster_outlet (
          outlet_id,
          is_active,
          outlet (
            id,
            name,
            address
          )
        )
      `)
      .eq("id", id)
      .single();

    if (error) throw error;
    
    // Transform data
    const transformedData = {
      ...data,
      outlets: data.capster_outlet?.map(co => ({
        ...co.outlet,
        is_active: co.is_active
      })) || [],
      capster_outlet: undefined
    };

    res.json({ success: true, data: transformedData });
  } catch (err) {
    res.status(404).json({ success: false, message: "Capster tidak ditemukan" });
  }
});

// ✅ Create new capster
app.post("/api/capsters", async (req, res) => {
  try {
    const { name, phone, specialization, experience_years, rating, photo_url, is_active, outlet_ids } = req.body;

    const { data, error } = await supabase
      .from("capster")
      .insert([
        {
          name,
          phone,
          specialization,
          experience_years,
          rating,
          photo_url,
          is_active,
        },
      ])
      .select();

    if (error) throw error;
    
    // Insert relations to outlets
    if (outlet_ids && outlet_ids.length > 0) {
      const relations = outlet_ids.map(outlet_id => ({
        capster_id: data[0].id,
        outlet_id: outlet_id,
        is_active: true
      }));
      
      const { error: relationError } = await supabase
        .from("capster_outlet")
        .insert(relations);
      
      if (relationError) throw relationError;
    }
    
    res.json({ success: true, message: "Capster berhasil ditambahkan", data: data[0] });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ Update capster
app.put("/api/capsters/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const { outlet_ids, ...updates } = req.body;
    
    updates.updated_at = new Date().toISOString();

    const { data, error } = await supabase
      .from("capster")
      .update(updates)
      .eq("id", id)
      .select();

    if (error) throw error;
    if (!data.length)
      return res.status(404).json({ success: false, message: "Capster tidak ditemukan" });

    // Update outlet relations if provided
    if (outlet_ids && Array.isArray(outlet_ids)) {
      // Delete existing relations
      await supabase
        .from("capster_outlet")
        .delete()
        .eq("capster_id", id);
      
      // Insert new relations
      if (outlet_ids.length > 0) {
        const relations = outlet_ids.map(outlet_id => ({
          capster_id: parseInt(id),
          outlet_id: outlet_id,
          is_active: true
        }));
        
        await supabase
          .from("capster_outlet")
          .insert(relations);
      }
    }

    res.json({ success: true, message: "Capster berhasil diperbarui", data: data[0] });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ Delete capster
app.delete("/api/capsters/:id", async (req, res) => {
  try {
    const { id } = req.params;

    const { error } = await supabase.from("capster").delete().eq("id", id);
    if (error) throw error;

    res.json({ success: true, message: `Capster dengan ID ${id} berhasil dihapus` });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ============================================================
// 📍 OUTLET API (UPDATED - GET DETAIL WITH CAPSTER & PRICELIST)
// ============================================================

// ✅ GET outlet detail with capsters and pricelist
app.get("/api/outlets/:id/detail", async (req, res) => {
  try {
    const { id } = req.params;
    
    // Get outlet data
    const { data: outlet, error: outletError } = await supabase
      .from("outlet")
      .select("*")
      .eq("id", id)
      .single();
    
    if (outletError) throw outletError;
    
    // Get capsters at this outlet
    const { data: capsterData, error: capsterError } = await supabase
      .from("capster_outlet")
      .select(`
        capster (
          id,
          name,
          phone,
          specialization,
          experience_years,
          rating,
          photo_url
        )
      `)
      .eq("outlet_id", id)
      .eq("is_active", true);
    
    if (capsterError) throw capsterError;
    
    // Get pricelist at this outlet
    const { data: pricelistData, error: pricelistError } = await supabase
      .from("pricelist_outlet")
      .select(`
        pricelist_barber (
          id,
          service_name,
          description,
          price,
          duration,
          category,
          image_url
        )
      `)
      .eq("outlet_id", id)
      .eq("is_available", true);
    
    if (pricelistError) throw pricelistError;
    
    // Transform data
    const result = {
      ...outlet,
      capsters: capsterData?.map(item => item.capster) || [],
      pricelist: pricelistData?.map(item => item.pricelist_barber) || []
    };
    
    res.json({ success: true, data: result });
  } catch (err) {
    res.status(404).json({ success: false, message: "Outlet tidak ditemukan" });
  }
});




// ====================== UPDATE USED (CAFE REWARDS) ======================
app.put("/api/redeemed-cafe-rewards/:id/used", async (req, res) => {
  try {
    const { id } = req.params;
    const { used } = req.body;

    if (typeof used !== "boolean") {
      return res.status(400).json({
        success: false,
        message: "Field 'used' harus bertipe boolean (true/false)",
      });
    }

    const { data, error } = await supabase
      .from("redeemed_cafe_rewards")
      .update({ used })
      .eq("id", id)
      .select();

    if (error) throw error;
    if (!data || data.length === 0)
      return res.status(404).json({ success: false, message: "Data tidak ditemukan" });

    res.json({
      success: true,
      message: `Status 'used' berhasil diubah menjadi ${used}`,
      data: data[0],
    });
  } catch (err) {
    console.error("❌ Error updating 'used':", err);
    res.status(500).json({ success: false, message: err.message });
  }
});




// Tripay Callback (Webhook)
app.post("/api/tripay/callback", async (req, res) => {
  try {
    const callbackSignature = req.headers['x-callback-signature'];
    const privateKey = process.env.TRIPAY_PRIVATE_KEY;

    // Validasi signature
    const json = JSON.stringify(req.body);
    const signature = crypto
      .createHmac('sha256', privateKey)
      .update(json)
      .digest('hex');

    if (signature !== callbackSignature) {
      return res.status(401).json({
        success: false,
        message: "Invalid signature"
      });
    }

    const { reference, status, merchant_ref } = req.body;

    // Update status transaksi
    await supabase
      .from("membership_transactions")
      .update({ 
        status: status,
        paid_at: status === 'PAID' ? new Date().toISOString() : null
      })
      .eq("reference", reference);

    // Jika PAID, auto upgrade membership
    if (status === 'PAID') {
      const { data: transaction } = await supabase
        .from("membership_transactions")
        .select("*")
        .eq("reference", reference)
        .single();

      if (transaction) {
        await supabase
          .from("users")
          .update({ 
            membership_level: "Silver",
            membership_upgraded_at: new Date().toISOString()
          })
          .eq("phone", transaction.customer_phone);
      }
    }

    res.json({ success: true });

  } catch (err) {
    console.error("❌ Tripay Callback Error:", err);
    res.status(500).json({ 
      success: false, 
      message: err.message 
    });
  }
});

// ================= OUTLET API =================

// ✅ GET all outlets
app.get("/api/outlets", async (req, res) => {
  try {
    const { is_active } = req.query;
    
    let query = supabase
      .from("outlet")
      .select("*")
      .order("name", { ascending: true });
    
    if (is_active !== undefined) {
      query = query.eq("is_active", is_active === 'true');
    }
    
    const { data, error } = await query;
    if (error) throw error;
    
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ GET outlet by ID
app.get("/api/outlets/:id", async (req, res) => {
  try {
    const { id } = req.params;
    
    const { data, error } = await supabase
      .from("outlet")
      .select("*")
      .eq("id", id)
      .single();
    
    if (error) throw error;
    
    res.json({ success: true, data });
  } catch (err) {
    res.status(404).json({ success: false, message: "Outlet tidak ditemukan" });
  }
});

// ✅ GET nearby outlets (outlet terdekat)
app.get("/api/outlets/nearby", async (req, res) => {
  try {
    const { latitude, longitude, radius = 10, limit = 5 } = req.query;

    console.log("🔍 Incoming request to /api/outlets/nearby");
    console.log("📍 Params:", { latitude, longitude, radius, limit });

    if (!latitude || !longitude) {
      console.warn("⚠️ Missing latitude or longitude!");
      return res.status(400).json({
        success: false,
        message: "Latitude dan longitude wajib diisi",
      });
    }

    console.log("🚀 Calling Supabase RPC: get_nearby_outlets");
    const { data, error } = await supabase.rpc("get_nearby_outlets", {
      user_lat: parseFloat(latitude),
      user_lng: parseFloat(longitude),
      max_distance: parseFloat(radius),
      result_limit: parseInt(limit),
    });

    if (error) {
      console.error("❌ RPC error:", error.message);

      console.log("🌀 Fallback: query manual dari tabel outlet...");
      const { data: outlets, error: queryError } = await supabase
        .from("outlet")
        .select("*")
        .eq("is_active", true);

      if (queryError) {
        console.error("❌ Query outlet error:", queryError.message);
        throw queryError;
      }

      console.log(`✅ Found ${outlets.length} outlets, calculating distance...`);
      const outletsWithDistance = outlets.map((outlet) => {
        const distance = calculateDistance(
          parseFloat(latitude),
          parseFloat(longitude),
          parseFloat(outlet.latitude),
          parseFloat(outlet.longitude)
        );
        return { ...outlet, distance_km: distance };
      });

      // Filter dan sort
      const nearbyOutlets = outletsWithDistance
        .filter((outlet) => outlet.distance_km <= parseFloat(radius))
        .sort((a, b) => a.distance_km - b.distance_km)
        .slice(0, parseInt(limit));

      console.log(`✅ Returning ${nearbyOutlets.length} nearby outlets`);
      return res.json({ success: true, data: nearbyOutlets });
    }

    console.log(`✅ RPC success, got ${data?.length || 0} results`);
    res.json({ success: true, data });
  } catch (err) {
    console.error("💥 Internal error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});


// Helper function untuk menghitung jarak (Haversine formula)
function calculateDistance(lat1, lon1, lat2, lon2) {
  const R = 6371; // Radius bumi dalam km
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  
  const a = 
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const distance = R * c;
  
  return Math.round(distance * 100) / 100; // Round to 2 decimal places
}

function toRad(degrees) {
  return degrees * (Math.PI / 180);
}

// ✅ CREATE new outlet
app.post("/api/outlets", async (req, res) => {
  try {
    const { 
      name, 
      address, 
      phone, 
      latitude, 
      longitude, 
      photo_url, 
      open_hours, 
      facilities,
      rating,
      total_reviews
    } = req.body;
    
    if (!name || !address || !latitude || !longitude) {
      return res.status(400).json({
        success: false,
        message: "Name, address, latitude, dan longitude wajib diisi"
      });
    }
    
    const { data, error } = await supabase
      .from("outlet")
      .insert([{
        name,
        address,
        phone,
        latitude,
        longitude,
        photo_url,
        open_hours,
        facilities,
        rating: rating || 0,
        total_reviews: total_reviews || 0,
        is_active: true
      }])
      .select();
    
    if (error) throw error;
    
    res.json({ 
      success: true, 
      message: "Outlet berhasil ditambahkan", 
      data: data[0] 
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ UPDATE outlet
app.put("/api/outlets/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const updates = { 
      ...req.body, 
      updated_at: new Date().toISOString() 
    };
    
    const { data, error } = await supabase
      .from("outlet")
      .update(updates)
      .eq("id", id)
      .select();
    
    if (error) throw error;
    
    if (!data.length) {
      return res.status(404).json({ 
        success: false, 
        message: "Outlet tidak ditemukan" 
      });
    }
    
    res.json({ 
      success: true, 
      message: "Outlet berhasil diperbarui", 
      data: data[0] 
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ DELETE outlet
app.delete("/api/outlets/:id", async (req, res) => {
  try {
    const { id } = req.params;
    
    const { error } = await supabase
      .from("outlet")
      .delete()
      .eq("id", id);
    
    if (error) throw error;
    
    res.json({ 
      success: true, 
      message: `Outlet dengan ID ${id} berhasil dihapus` 
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ================= PRICELIST BARBER API =================

// ✅ GET all pricelist
// ================= PRICELIST BARBER API (UPDATED WITH OUTLET RELATION) =================

// ✅ GET all pricelist with outlets
app.get("/api/pricelist-barber", async (req, res) => {
  try {
    const { category, is_active, outlet_id } = req.query;
    
    let query = `
      SELECT 
        pb.*,
        COALESCE(
          ARRAY_AGG(
            DISTINCT o.name
          ) FILTER (WHERE o.id IS NOT NULL),
          ARRAY[]::text[]
        ) as outlet_names,
        COUNT(DISTINCT po.outlet_id) as total_outlets
      FROM pricelist_barber pb
      LEFT JOIN pricelist_outlet po ON pb.id = po.pricelist_id AND po.is_available = true
      LEFT JOIN outlet o ON po.outlet_id = o.id
      WHERE 1=1
    `;
    
    const params = [];
    let paramIndex = 1;
    
    if (category) {
      query += ` AND pb.category = $${paramIndex}`;
      params.push(category);
      paramIndex++;
    }
    
    if (is_active !== undefined) {
      query += ` AND pb.is_active = $${paramIndex}`;
      params.push(is_active === 'true');
      paramIndex++;
    }
    
    if (outlet_id) {
      query += ` AND po.outlet_id = $${paramIndex}`;
      params.push(parseInt(outlet_id));
      paramIndex++;
    }
    
    query += `
      GROUP BY pb.id
      ORDER BY pb.category, pb.price
    `;
    
    const { data, error } = await supabase.rpc('execute_sql', { 
      query_text: query,
      params: params 
    });
    
    if (error) {
      // Fallback ke query biasa jika RPC tidak tersedia
      const { data: pricelistData, error: pricelistError } = await supabase
        .from("pricelist_barber")
        .select(`
          *,
          pricelist_outlet!inner (
            outlet_id,
            outlet (
              id,
              name
            )
          )
        `)
        .eq("is_active", true);
      
      if (pricelistError) throw pricelistError;
      
      // Transform data
      const transformedData = pricelistData.map(item => ({
        ...item,
        outlet_names: item.pricelist_outlet?.map(po => po.outlet?.name) || [],
        total_outlets: item.pricelist_outlet?.length || 0,
        pricelist_outlet: undefined
      }));
      
      return res.json({ success: true, data: transformedData });
    }
    
    res.json({ success: true, data });
  } catch (err) {
    console.error("Error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ GET pricelist by ID with outlets
app.get("/api/pricelist-barber/:id", async (req, res) => {
  try {
    const { id } = req.params;
    
    const { data, error } = await supabase
      .from("pricelist_barber")
      .select(`
        *,
        pricelist_outlet (
          outlet_id,
          is_available,
          outlet (
            id,
            name,
            address,
            phone
          )
        )
      `)
      .eq("id", id)
      .single();
    
    if (error) throw error;
    
    // Transform data
    const transformedData = {
      ...data,
      outlets: data.pricelist_outlet?.map(po => ({
        ...po.outlet,
        is_available: po.is_available
      })) || [],
      outlet_names: data.pricelist_outlet?.map(po => po.outlet?.name) || [],
      total_outlets: data.pricelist_outlet?.length || 0,
      pricelist_outlet: undefined
    };
    
    res.json({ success: true, data: transformedData });
  } catch (err) {
    res.status(404).json({ 
      success: false, 
      message: "Pricelist tidak ditemukan" 
    });
  }
});

// ✅ GET pricelist grouped by category with outlets
app.get("/api/pricelist-barber/grouped/by-category", async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("pricelist_barber")
      .select(`
        *,
        pricelist_outlet (
          outlet_id,
          outlet (
            id,
            name
          )
        )
      `)
      .eq("is_active", true)
      .order("category", { ascending: true })
      .order("price", { ascending: true });
    
    if (error) throw error;
    
    // Transform and group by category
    const transformedData = data.map(item => ({
      ...item,
      outlet_names: item.pricelist_outlet?.map(po => po.outlet?.name) || [],
      total_outlets: item.pricelist_outlet?.length || 0,
      pricelist_outlet: undefined
    }));
    
    const grouped = transformedData.reduce((acc, item) => {
      const category = item.category || 'Other';
      if (!acc[category]) {
        acc[category] = [];
      }
      acc[category].push(item);
      return acc;
    }, {});
    
    res.json({ success: true, data: grouped });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ CREATE new pricelist with outlets
app.post("/api/pricelist-barber", async (req, res) => {
  try {
    const { 
      service_name, 
      description, 
      price, 
      duration, 
      category, 
      image_url,
      outlet_ids // Array of outlet IDs
    } = req.body;
    
    if (!service_name || !price) {
      return res.status(400).json({
        success: false,
        message: "Service name dan price wajib diisi"
      });
    }
    
    // Insert pricelist
    const { data: pricelistData, error: pricelistError } = await supabase
      .from("pricelist_barber")
      .insert([{
        service_name,
        description,
        price,
        duration,
        category,
        image_url,
        is_active: true
      }])
      .select()
      .single();
    
    if (pricelistError) throw pricelistError;
    
    // Insert relations to outlets
    if (outlet_ids && outlet_ids.length > 0) {
      const relations = outlet_ids.map(outlet_id => ({
        pricelist_id: pricelistData.id,
        outlet_id: outlet_id,
        is_available: true
      }));
      
      const { error: relationError } = await supabase
        .from("pricelist_outlet")
        .insert(relations);
      
      if (relationError) throw relationError;
    }
    
    res.json({ 
      success: true, 
      message: "Pricelist berhasil ditambahkan", 
      data: pricelistData 
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ UPDATE pricelist and outlets
app.put("/api/pricelist-barber/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const { outlet_ids, ...updates } = req.body;
    
    updates.updated_at = new Date().toISOString();
    
    // Update pricelist
    const { data: pricelistData, error: pricelistError } = await supabase
      .from("pricelist_barber")
      .update(updates)
      .eq("id", id)
      .select();
    
    if (pricelistError) throw pricelistError;
    
    if (!pricelistData.length) {
      return res.status(404).json({ 
        success: false, 
        message: "Pricelist tidak ditemukan" 
      });
    }
    
    // Update outlet relations if provided
    if (outlet_ids && Array.isArray(outlet_ids)) {
      // Delete existing relations
      await supabase
        .from("pricelist_outlet")
        .delete()
        .eq("pricelist_id", id);
      
      // Insert new relations
      if (outlet_ids.length > 0) {
        const relations = outlet_ids.map(outlet_id => ({
          pricelist_id: parseInt(id),
          outlet_id: outlet_id,
          is_available: true
        }));
        
        await supabase
          .from("pricelist_outlet")
          .insert(relations);
      }
    }
    
    res.json({ 
      success: true, 
      message: "Pricelist berhasil diperbarui", 
      data: pricelistData[0] 
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ DELETE pricelist (akan auto-delete relations karena ON DELETE CASCADE)
app.delete("/api/pricelist-barber/:id", async (req, res) => {
  try {
    const { id } = req.params;
    
    const { error } = await supabase
      .from("pricelist_barber")
      .delete()
      .eq("id", id);
    
    if (error) throw error;
    
    res.json({ 
      success: true, 
      message: `Pricelist dengan ID ${id} berhasil dihapus` 
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ================= PRICELIST OUTLET RELATION API =================

// ✅ GET outlets by pricelist
app.get("/api/pricelist-barber/:id/outlets", async (req, res) => {
  try {
    const { id } = req.params;
    
    const { data, error } = await supabase
      .from("pricelist_outlet")
      .select(`
        *,
        outlet (
          id,
          name,
          address,
          phone,
          latitude,
          longitude,
          photo_url,
          open_hours
        )
      `)
      .eq("pricelist_id", id)
      .eq("is_available", true);
    
    if (error) throw error;
    
    const outlets = data.map(item => ({
      ...item.outlet,
      relation_id: item.id,
      is_available: item.is_available
    }));
    
    res.json({ success: true, data: outlets });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ ADD pricelist to outlet
app.post("/api/pricelist-outlet", async (req, res) => {
  try {
    const { pricelist_id, outlet_id, is_available = true } = req.body;
    
    if (!pricelist_id || !outlet_id) {
      return res.status(400).json({
        success: false,
        message: "pricelist_id dan outlet_id wajib diisi"
      });
    }
    
    const { data, error } = await supabase
      .from("pricelist_outlet")
      .insert([{
        pricelist_id,
        outlet_id,
        is_available
      }])
      .select();
    
    if (error) throw error;
    
    res.json({ 
      success: true, 
      message: "Relasi berhasil ditambahkan", 
      data: data[0] 
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ UPDATE pricelist outlet availability
app.put("/api/pricelist-outlet/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const { is_available } = req.body;
    
    const { data, error } = await supabase
      .from("pricelist_outlet")
      .update({ 
        is_available,
        updated_at: new Date().toISOString() 
      })
      .eq("id", id)
      .select();
    
    if (error) throw error;
    
    res.json({ 
      success: true, 
      message: "Status berhasil diperbarui", 
      data: data[0] 
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ DELETE pricelist from outlet
app.delete("/api/pricelist-outlet/:id", async (req, res) => {
  try {
    const { id } = req.params;
    
    const { error } = await supabase
      .from("pricelist_outlet")
      .delete()
      .eq("id", id);
    
    if (error) throw error;
    
    res.json({ 
      success: true, 
      message: "Relasi berhasil dihapus" 
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ================= OPTIONAL: SUPABASE FUNCTION =================
// Jika ingin menggunakan Supabase function untuk nearby outlets,
// jalankan SQL berikut di Supabase SQL Editor:

/*
CREATE OR REPLACE FUNCTION get_nearby_outlets(
  user_lat DECIMAL,
  user_lng DECIMAL,
  max_distance DECIMAL DEFAULT 10,
  result_limit INT DEFAULT 5
)
RETURNS TABLE (
  id INT,
  name VARCHAR,
  address TEXT,
  phone VARCHAR,
  latitude DECIMAL,
  longitude DECIMAL,
  photo_url TEXT,
  open_hours VARCHAR,
  facilities TEXT[],
  is_active BOOLEAN,
  rating DECIMAL,
  total_reviews INT,
  distance_km DECIMAL,
  created_at TIMESTAMP,
  updated_at TIMESTAMP
) AS $$
BEGIN
  RETURN QUERY
  SELECT 
    o.*,
    calculate_distance(user_lat, user_lng, o.latitude, o.longitude) as distance_km
  FROM outlet o
  WHERE o.is_active = true
    AND calculate_distance(user_lat, user_lng, o.latitude, o.longitude) <= max_distance
  ORDER BY distance_km ASC
  LIMIT result_limit;
END;
$$ LANGUAGE plpgsql;
*/

// ================= SERVER =================

// ==================== LOG STYLE API ====================

// GET all log styles by user
// ==================== LOG STYLE API (UPDATED) ====================

// ✅ GET all log styles (for admin - all users)
app.get("/api/hair-style-logs", async (req, res) => {
  try {
    const { user_id, outlet_id, capster_id, start_date, end_date, limit = 100, offset = 0 } = req.query;

    let query = supabase
      .from("hair_style_logs")
      .select(`
        *,
        outlet:outlet(id, name, address, photo_url),
        capster:capster(id, name, photo_url, specialization)
      `, { count: 'exact' })
      .order("cut_date", { ascending: false })
      .range(offset, offset + parseInt(limit) - 1);

    // Apply filters
    if (user_id) query = query.eq("user_id", user_id);
    if (outlet_id) query = query.eq("outlet_id", outlet_id);
    if (capster_id) query = query.eq("capster_id", capster_id);
    if (start_date) query = query.gte("cut_date", start_date);
    if (end_date) query = query.lte("cut_date", end_date);

    const { data, error, count } = await query;

    if (error) throw error;

    res.json({
      success: true,
      data: data || [],
      pagination: {
        total: count,
        limit: parseInt(limit),
        offset: parseInt(offset)
      }
    });
  } catch (err) {
    console.error("❌ Get all logs error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ GET all log styles by user (existing endpoint - keep as is)
app.get("/api/hair-style-logs/user/:userId", async (req, res) => {
  try {
    const { userId } = req.params;
    const { limit = 20, offset = 0 } = req.query;

    const { data, error, count } = await supabase
      .from("hair_style_logs")
      .select(`
        *,
        outlet:outlet(id, name, address, photo_url),
        capster:capster(id, name, photo_url, specialization)
      `, { count: 'exact' })
      .eq("user_id", userId)
      .order("cut_date", { ascending: false })
      .range(offset, offset + parseInt(limit) - 1);

    if (error) throw error;

    res.json({
      success: true,
      data: data || [],
      pagination: {
        total: count,
        limit: parseInt(limit),
        offset: parseInt(offset)
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ GET single log style by ID (existing - keep as is)
app.get("/api/hair-style-logs/:id", async (req, res) => {
  try {
    const { id } = req.params;

    const { data, error } = await supabase
      .from("hair_style_logs")
      .select(`
        *,
        outlet:outlet(id, name, address, photo_url),
        capster:capster(id, name, photo_url, specialization)
      `)
      .eq("id", id)
      .single();

    if (error) throw error;

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Log style tidak ditemukan"
      });
    }

    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ POST create new log style (existing - keep as is)
app.post("/api/hair-style-logs", async (req, res) => {
  try {
    const {
      user_id,
      outlet_id,
      capster_id,
      cut_date,
      notes,
      // Model Rambut
      model_atas,
      model_samping,
      jenis_rambut,
      tekstur_rambut,
      ketebalan_rambut,
      // Detail Fade
      tipe_gradasi_fade,
      garis_batas,
      guard_number_bawah,
      guard_number_tengah,
      guard_number_atas,
      // Detail Potongan
      teknik_tambahan_belakang,
      depan_poni,
      bentuk_potongan,
      teknik_tambahan_atas,
      // Detail Garis
      garis_depan,
      garis_belakang,
      garis_telinga,
      // Styling & Finishing
      produk_finishing,
      arah_styling,
      volume,
      // Foto Hasil
      photo_depan,
      photo_belakang,
      photo_samping_kiri,
      photo_samping_kanan,
      photo_serong_kiri,
      photo_serong_kanan,
      photo_belakang_serong_kiri,
      photo_belakang_serong_kanan
    } = req.body;

    // Validasi field wajib
    if (!user_id || !outlet_id || !capster_id) {
      return res.status(400).json({
        success: false,
        message: "User ID, Outlet ID, dan Capster ID wajib diisi"
      });
    }

    const { data, error } = await supabase
      .from("hair_style_logs")
      .insert([{
        user_id,
        outlet_id,
        capster_id,
        cut_date: cut_date || new Date().toISOString().split('T')[0],
        notes,
        model_atas,
        model_samping,
        jenis_rambut,
        tekstur_rambut,
        ketebalan_rambut,
        tipe_gradasi_fade,
        garis_batas,
        guard_number_bawah,
        guard_number_tengah,
        guard_number_atas,
        teknik_tambahan_belakang,
        depan_poni,
        bentuk_potongan,
        teknik_tambahan_atas,
        garis_depan,
        garis_belakang,
        garis_telinga,
        produk_finishing,
        arah_styling,
        volume,
        photo_depan,
        photo_belakang,
        photo_samping_kiri,
        photo_samping_kanan,
        photo_serong_kiri,
        photo_serong_kanan,
        photo_belakang_serong_kiri,
        photo_belakang_serong_kanan
      }])
      .select()
      .single();

    if (error) throw error;

    res.status(201).json({
      success: true,
      message: "Log style berhasil dibuat",
      data
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ PUT update log style (existing - keep as is)
app.put("/api/hair-style-logs/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const updateData = req.body;

    // Remove fields yang tidak boleh diupdate
    delete updateData.id;
    delete updateData.created_at;
    delete updateData.user_id; // User ID tidak boleh diubah

    const { data, error } = await supabase
      .from("hair_style_logs")
      .update(updateData)
      .eq("id", id)
      .select()
      .single();

    if (error) throw error;

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Log style tidak ditemukan"
      });
    }

    res.json({
      success: true,
      message: "Log style berhasil diupdate",
      data
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ DELETE log style (existing - keep as is)
app.delete("/api/hair-style-logs/:id", async (req, res) => {
  try {
    const { id } = req.params;

    const { error } = await supabase
      .from("hair_style_logs")
      .delete()
      .eq("id", id);

    if (error) throw error;

    res.json({
      success: true,
      message: `Log style dengan ID ${id} berhasil dihapus`
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ GET dropdown options for outlets (existing - keep as is)
app.get("/api/hair-style-logs/options/outlets", async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("outlet")
      .select("id, name, address")
      .eq("is_active", true)
      .order("name");

    if (error) throw error;

    res.json({ success: true, data: data || [] });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ GET dropdown options for capsters by outlet (existing - keep as is)
app.get("/api/hair-style-logs/options/capsters/:outletId", async (req, res) => {
  try {
    const { outletId } = req.params;

    const { data, error } = await supabase
      .from("capster_outlet")
      .select(`
        capster (
          id,
          name,
          photo_url,
          specialization
        )
      `)
      .eq("outlet_id", outletId)
      .eq("is_active", true);

    if (error) throw error;

    // Transform data
    const capsters = data.map(item => item.capster).filter(Boolean);

    res.json({ success: true, data: capsters });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ==================== NEW: STATISTICS API ====================

// ✅ GET log style statistics
app.get("/api/hair-style-logs/stats/summary", async (req, res) => {
  try {
    const { outlet_id, capster_id, start_date, end_date } = req.query;
    
    let query = supabase
      .from("hair_style_logs")
      .select("id, user_id, outlet_id, capster_id, cut_date, created_at");
    
    if (outlet_id) query = query.eq("outlet_id", outlet_id);
    if (capster_id) query = query.eq("capster_id", capster_id);
    if (start_date) query = query.gte("cut_date", start_date);
    if (end_date) query = query.lte("cut_date", end_date);
    
    const { data, error } = await query;
    if (error) throw error;

    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const thisMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    const stats = {
      total: data.length,
      total_users: new Set(data.map(l => l.user_id)).size,
      this_month: data.filter(l => new Date(l.cut_date) >= thisMonthStart).length,
      today: data.filter(l => {
        const logDate = new Date(l.cut_date);
        return logDate >= today;
      }).length,
      by_outlet: {},
      by_capster: {},
      recent_7_days: []
    };

    // Group by outlet
    data.forEach(log => {
      if (!stats.by_outlet[log.outlet_id]) {
        stats.by_outlet[log.outlet_id] = 0;
      }
      stats.by_outlet[log.outlet_id]++;
    });

    // Group by capster
    data.forEach(log => {
      if (!stats.by_capster[log.capster_id]) {
        stats.by_capster[log.capster_id] = 0;
      }
      stats.by_capster[log.capster_id]++;
    });

    // Recent 7 days trend
    for (let i = 6; i >= 0; i--) {
      const date = new Date();
      date.setDate(date.getDate() - i);
      const dateStr = date.toISOString().split('T')[0];
      
      const count = data.filter(l => l.cut_date === dateStr).length;
      
      stats.recent_7_days.push({
        date: dateStr,
        count: count
      });
    }

    res.json({ success: true, data: stats });
  } catch (err) {
    console.error("❌ Get log stats error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ==================== NEW: BULK OPERATIONS ====================

// ✅ BULK DELETE log styles
app.post("/api/hair-style-logs/bulk-delete", async (req, res) => {
  try {
    const { ids } = req.body;

    if (!ids || !Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({
        success: false,
        message: "IDs array wajib diisi"
      });
    }

    const { error } = await supabase
      .from("hair_style_logs")
      .delete()
      .in("id", ids);

    if (error) throw error;

    res.json({
      success: true,
      message: `${ids.length} log style berhasil dihapus`
    });
  } catch (err) {
    console.error("❌ Bulk delete error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ==================== NEW: EXPORT API ====================

// ✅ EXPORT log styles to CSV
app.get("/api/hair-style-logs/export/csv", async (req, res) => {
  try {
    const { user_id, outlet_id, capster_id, start_date, end_date } = req.query;

    let query = supabase
      .from("hair_style_logs")
      .select(`
        *,
        outlet:outlet(name),
        capster:capster(name)
      `)
      .order("cut_date", { ascending: false });

    if (user_id) query = query.eq("user_id", user_id);
    if (outlet_id) query = query.eq("outlet_id", outlet_id);
    if (capster_id) query = query.eq("capster_id", capster_id);
    if (start_date) query = query.gte("cut_date", start_date);
    if (end_date) query = query.lte("cut_date", end_date);

    const { data, error } = await query;
    if (error) throw error;

    // Create CSV
    const csv = [
      // Header
      'ID,User ID,Outlet,Capster,Tanggal,Model Atas,Model Samping,Jenis Rambut,Tipe Fade,Notes',
      // Data
      ...data.map(log => [
        log.id,
        log.user_id,
        log.outlet?.name || '',
        log.capster?.name || '',
        log.cut_date,
        log.model_atas || '',
        log.model_samping || '',
        log.jenis_rambut || '',
        log.tipe_gradasi_fade || '',
        (log.notes || '').replace(/,/g, ';')
      ].join(','))
    ].join('\n');

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename=hair-style-logs-${Date.now()}.csv`);
    res.send(csv);
  } catch (err) {
    console.error("❌ Export CSV error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ==================== COMPLAINTS & FAQ API ====================
// Add these routes to your existing server.js

// ==================== FAQ ROUTES ====================

// ✅ GET all FAQs
app.get("/api/faqs", async (req, res) => {
  try {
    const { category } = req.query;
    
    let query = supabase
      .from("faqs")
      .select("*")
      .eq("is_active", true)
      .order("order_number", { ascending: true });
    
    if (category) {
      query = query.eq("category", category);
    }
    
    const { data, error } = await query;
    if (error) throw error;
    
    res.json({ success: true, data: data || [] });
  } catch (err) {
    console.error("❌ Error fetching FAQs:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ GET FAQs by category
app.get("/api/faqs/category/:category", async (req, res) => {
  try {
    const { category } = req.params;
    
    const { data, error } = await supabase
      .from("faqs")
      .select("*")
      .eq("category", category)
      .eq("is_active", true)
      .order("order_number", { ascending: true });
    
    if (error) throw error;
    
    res.json({ success: true, data: data || [] });
  } catch (err) {
    console.error("❌ Error fetching FAQs by category:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ GET single FAQ by ID
app.get("/api/faqs/:id", async (req, res) => {
  try {
    const { id } = req.params;
    
    const { data, error } = await supabase
      .from("faqs")
      .select("*")
      .eq("id", id)
      .single();
    
    if (error) throw error;
    
    res.json({ success: true, data });
  } catch (err) {
    res.status(404).json({ success: false, message: "FAQ tidak ditemukan" });
  }
});

// ✅ CREATE new FAQ (Admin only)
app.post("/api/faqs", async (req, res) => {
  try {
    const { question, answer, category, order_number, is_active } = req.body;
    
    if (!question || !answer) {
      return res.status(400).json({
        success: false,
        message: "Question dan answer wajib diisi"
      });
    }
    
    const { data, error } = await supabase
      .from("faqs")
      .insert([{
        question,
        answer,
        category,
        order_number: order_number || 0,
        is_active: is_active !== undefined ? is_active : true
      }])
      .select();
    
    if (error) throw error;
    
    res.json({
      success: true,
      message: "FAQ berhasil ditambahkan",
      data: data[0]
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ UPDATE FAQ (Admin only)
app.put("/api/faqs/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const updates = {
      ...req.body,
      updated_at: new Date().toISOString()
    };
    
    const { data, error } = await supabase
      .from("faqs")
      .update(updates)
      .eq("id", id)
      .select();
    
    if (error) throw error;
    
    if (!data || data.length === 0) {
      return res.status(404).json({
        success: false,
        message: "FAQ tidak ditemukan"
      });
    }
    
    res.json({
      success: true,
      message: "FAQ berhasil diperbarui",
      data: data[0]
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ DELETE FAQ (Admin only)
app.delete("/api/faqs/:id", async (req, res) => {
  try {
    const { id } = req.params;
    
    const { error } = await supabase
      .from("faqs")
      .delete()
      .eq("id", id);
    
    if (error) throw error;
    
    res.json({
      success: true,
      message: `FAQ dengan ID ${id} berhasil dihapus`
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ==================== COMPLAINTS ROUTES ====================

// ✅ GET all complaints (Admin)
app.get("/api/complaints", async (req, res) => {
  try {
    const { status, priority, user_id } = req.query;
    
    let query = supabase
      .from("complaints")
      .select(`
        *,
        users (
          id,
          name,
          email,
          phone
        ),
        complaint_images (
          id,
          image_url
        )
      `)
      .order("created_at", { ascending: false });
    
    if (status) query = query.eq("status", status);
    if (priority) query = query.eq("priority", priority);
    if (user_id) query = query.eq("user_id", user_id);
    
    const { data, error } = await query;
    if (error) throw error;
    
    res.json({ success: true, data: data || [] });
  } catch (err) {
    console.error("❌ Error fetching complaints:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ GET complaints by user ID
app.get("/api/complaints/user/:user_id", async (req, res) => {
  try {
    const { user_id } = req.params;
    
    const { data, error } = await supabase
      .from("complaints")
      .select(`
        *,
        complaint_images (
          id,
          image_url
        )
      `)
      .eq("user_id", user_id)
      .order("created_at", { ascending: false });
    
    if (error) throw error;
    
    res.json({ success: true, data: data || [] });
  } catch (err) {
    console.error("❌ Error fetching user complaints:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ GET single complaint by ID
app.get("/api/complaints/:id", async (req, res) => {
  try {
    const { id } = req.params;
    
    const { data, error } = await supabase
      .from("complaints")
      .select(`
        *,
        users (
          id,
          name,
          email,
          phone
        ),
        complaint_images (
          id,
          image_url
        )
      `)
      .eq("id", id)
      .single();
    
    if (error) throw error;
    
    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Keluhan tidak ditemukan"
      });
    }
    
    res.json({ success: true, data });
  } catch (err) {
    res.status(404).json({ success: false, message: "Keluhan tidak ditemukan" });
  }
});

// ✅ CREATE new complaint (with multiple images)
app.post("/api/complaints", upload.array('images', 5), async (req, res) => {
  try {
    const { user_id, title, description, priority } = req.body;
    
    // Validasi
    if (!user_id || !title || !description) {
      return res.status(400).json({
        success: false,
        message: "User ID, title, dan description wajib diisi"
      });
    }
    
    // Validasi user exists
    const { data: userData, error: userError } = await supabase
      .from("users")
      .select("id")
      .eq("id", user_id)
      .single();
    
    if (userError || !userData) {
      return res.status(404).json({
        success: false,
        message: "User tidak ditemukan"
      });
    }
    
    // Insert complaint
    const { data: complaintData, error: complaintError } = await supabase
      .from("complaints")
      .insert([{
        user_id,
        title,
        description,
        priority: priority || 'Normal',
        status: 'Pending'
      }])
      .select()
      .single();
    
    if (complaintError) throw complaintError;
    
    // Upload images jika ada
    const imageUrls = [];
    if (req.files && req.files.length > 0) {
      for (const file of req.files) {
        const fileName = `complaint-${complaintData.id}-${Date.now()}-${Math.random().toString(36).substring(7)}.jpg`;
        const filePath = `complaints/${fileName}`;
        
        // Upload ke Supabase Storage
        const { data: uploadData, error: uploadError } = await supabase.storage
          .from('complaint-images')
          .upload(filePath, file.buffer, {
            contentType: file.mimetype,
            upsert: false
          });
        
        if (uploadError) {
          console.error("Upload error:", uploadError);
          continue;
        }
        
        // Get public URL
        const { data: publicUrlData } = supabase.storage
          .from('complaint-images')
          .getPublicUrl(filePath);
        
        imageUrls.push(publicUrlData.publicUrl);
        
        // Insert ke complaint_images table
        await supabase
          .from("complaint_images")
          .insert([{
            complaint_id: complaintData.id,
            image_url: publicUrlData.publicUrl
          }]);
      }
    }
    
    // Get complete data with images
    const { data: completeData } = await supabase
      .from("complaints")
      .select(`
        *,
        complaint_images (
          id,
          image_url
        )
      `)
      .eq("id", complaintData.id)
      .single();
    
    res.status(201).json({
      success: true,
      message: "Keluhan berhasil dibuat",
      data: completeData
    });
  } catch (err) {
    console.error("❌ Create complaint error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ UPDATE complaint (untuk response dari admin)
app.put("/api/complaints/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const updates = {
      ...req.body,
      updated_at: new Date().toISOString()
    };
    
    const { data, error } = await supabase
      .from("complaints")
      .update(updates)
      .eq("id", id)
      .select(`
        *,
        complaint_images (
          id,
          image_url
        )
      `)
      .single();
    
    if (error) throw error;
    
    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Keluhan tidak ditemukan"
      });
    }
    
    res.json({
      success: true,
      message: "Keluhan berhasil diperbarui",
      data
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ UPDATE complaint status
app.put("/api/complaints/:id/status", async (req, res) => {
  try {
    const { id } = req.params;
    const { status, response } = req.body;
    
    if (!status) {
      return res.status(400).json({
        success: false,
        message: "Status wajib diisi"
      });
    }
    
    const updates = {
      status,
      updated_at: new Date().toISOString()
    };
    
    if (response) {
      updates.response = response;
    }
    
    const { data, error } = await supabase
      .from("complaints")
      .update(updates)
      .eq("id", id)
      .select()
      .single();
    
    if (error) throw error;
    
    res.json({
      success: true,
      message: "Status keluhan berhasil diperbarui",
      data
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ DELETE complaint
app.delete("/api/complaints/:id", async (req, res) => {
  try {
    const { id } = req.params;
    
    // Get images first untuk delete dari storage
    const { data: images } = await supabase
      .from("complaint_images")
      .select("image_url")
      .eq("complaint_id", id);
    
    // Delete images from storage
    if (images && images.length > 0) {
      for (const img of images) {
        const path = img.image_url.split('/complaints/')[1];
        if (path) {
          await supabase.storage
            .from('complaint-images')
            .remove([`complaints/${path}`]);
        }
      }
    }
    
    // Delete complaint (cascade akan delete images dari table)
    const { error } = await supabase
      .from("complaints")
      .delete()
      .eq("id", id);
    
    if (error) throw error;
    
    res.json({
      success: true,
      message: `Keluhan dengan ID ${id} berhasil dihapus`
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ GET complaint statistics (untuk dashboard admin)
app.get("/api/complaints/stats/summary", async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("complaints")
      .select("status, priority");
    
    if (error) throw error;
    
    const stats = {
      total: data.length,
      by_status: {
        pending: data.filter(c => c.status === 'Pending').length,
        in_progress: data.filter(c => c.status === 'In Progress').length,
        resolved: data.filter(c => c.status === 'Resolved').length,
        rejected: data.filter(c => c.status === 'Rejected').length
      },
      by_priority: {
        normal: data.filter(c => c.priority === 'Normal').length,
        medium: data.filter(c => c.priority === 'Medium').length,
        high: data.filter(c => c.priority === 'High').length
      }
    };
    
    res.json({ success: true, data: stats });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ==================== COMPLAINT IMAGES ROUTES ====================

// ✅ DELETE single complaint image
app.delete("/api/complaint-images/:id", async (req, res) => {
  try {
    const { id } = req.params;
    
    // Get image data first
    const { data: imageData, error: fetchError } = await supabase
      .from("complaint_images")
      .select("image_url")
      .eq("id", id)
      .single();
    
    if (fetchError) throw fetchError;
    
    // Delete from storage
    const path = imageData.image_url.split('/complaints/')[1];
    if (path) {
      await supabase.storage
        .from('complaint-images')
        .remove([`complaints/${path}`]);
    }
    
    // Delete from database
    const { error } = await supabase
      .from("complaint_images")
      .delete()
      .eq("id", id);
    
    if (error) throw error;
    
    res.json({
      success: true,
      message: "Gambar berhasil dihapus"
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ==================== DRAFT TRANSACTIONS API ====================

/**
 * 📝 GET all draft transactions
 * Query params: outlet_id, cashier_id, status
 */
app.get("/api/draft-transactions", async (req, res) => {
  try {
    const { outlet_id, cashier_id, status = 'draft' } = req.query;
    
    let query = supabase
      .from("draft_transactions")
      .select(`
        *,
        draft_items (
          id,
          inventory_id,
          item_name,
          item_type,
          quantity,
          unit_price,
          subtotal
        )
      `)
      .order("updated_at", { ascending: false });
    
    if (outlet_id) query = query.eq("outlet_id", outlet_id);
    if (cashier_id) query = query.eq("cashier_id", cashier_id);
    if (status) query = query.eq("status", status);
    
    const { data, error } = await query;
    if (error) throw error;
    
    res.json({ 
      success: true, 
      data: data || [],
      total: data?.length || 0
    });
  } catch (err) {
    console.error("❌ Get draft transactions error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

/**
 * 📝 GET single draft transaction by ID
 */
app.get("/api/draft-transactions/:id", async (req, res) => {
  try {
    const { id } = req.params;
    
    const { data, error } = await supabase
      .from("draft_transactions")
      .select(`
        *,
        draft_items (
          id,
          inventory_id,
          item_name,
          item_type,
          quantity,
          unit_price,
          subtotal
        )
      `)
      .eq("id", id)
      .single();
    
    if (error) throw error;
    
    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Draft transaction tidak ditemukan"
      });
    }
    
    res.json({ success: true, data });
  } catch (err) {
    console.error("❌ Get draft transaction error:", err);
    res.status(404).json({ success: false, message: "Draft tidak ditemukan" });
  }
});

/**
 * 📝 CREATE/UPDATE draft transaction (auto-save cart)
 * Jika draft_id ada, akan update. Jika tidak, akan create baru
 */
app.post("/api/draft-transactions", async (req, res) => {
  try {
    const {
      draft_id, // Optional: untuk update existing draft
      outlet_id,
      cashier_id,
      cashier_name,
      customer_name,
      service_type,
      capster_id,
      capster_name,
      items,
      metode_serving,
      no_meja,
      notes,
      subtotal,
      discount_percentage,
      discount_amount,
      total_amount
    } = req.body;

    // Validasi
    if (!outlet_id || !items || items.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Outlet dan items wajib diisi"
      });
    }

    // Jika ada draft_id, update existing draft
    if (draft_id) {
      // Update draft transaction
      const { data: draftData, error: draftError } = await supabase
        .from("draft_transactions")
        .update({
          customer_name,
          service_type,
          capster_id,
          capster_name,
          metode_serving,
          no_meja,
          notes,
          subtotal,
          discount_percentage,
          discount_amount,
          total_amount,
          updated_at: new Date().toISOString()
        })
        .eq("id", draft_id)
        .select()
        .single();

      if (draftError) throw draftError;

      // Delete old items
      await supabase
        .from("draft_items")
        .delete()
        .eq("draft_transaction_id", draft_id);

      // Insert new items
      const itemsToInsert = items.map(item => ({
        draft_transaction_id: draft_id,
        inventory_id: item.inventory_id,
        item_name: item.item_name || item.name,
        item_type: item.item_type || item.type,
        quantity: item.quantity,
        unit_price: item.unit_price || item.price,
        subtotal: item.subtotal || (item.quantity * (item.unit_price || item.price))
      }));

      const { error: itemsError } = await supabase
        .from("draft_items")
        .insert(itemsToInsert);

      if (itemsError) throw itemsError;

      // Get complete data
      const { data: completeData } = await supabase
        .from("draft_transactions")
        .select(`
          *,
          draft_items (*)
        `)
        .eq("id", draft_id)
        .single();

      return res.json({
        success: true,
        message: "Draft berhasil diupdate",
        data: completeData
      });
    }

    // Create new draft
    const { data: draftData, error: draftError } = await supabase
      .from("draft_transactions")
      .insert([{
        outlet_id,
        cashier_id,
        cashier_name,
        customer_name,
        service_type,
        capster_id,
        capster_name,
        metode_serving: metode_serving || 'Dine In',
        no_meja: no_meja || 'N/A',
        notes,
        subtotal: subtotal || 0,
        discount_percentage: discount_percentage || 0,
        discount_amount: discount_amount || 0,
        total_amount: total_amount || subtotal || 0,
        status: 'draft'
      }])
      .select()
      .single();

    if (draftError) throw draftError;

    // Insert items
    const itemsToInsert = items.map(item => ({
      draft_transaction_id: draftData.id,
      inventory_id: item.inventory_id,
      item_name: item.item_name || item.name,
      item_type: item.item_type || item.type,
      quantity: item.quantity,
      unit_price: item.unit_price || item.price,
      subtotal: item.subtotal || (item.quantity * (item.unit_price || item.price))
    }));

    const { error: itemsError } = await supabase
      .from("draft_items")
      .insert(itemsToInsert);

    if (itemsError) throw itemsError;

    // Get complete data
    const { data: completeData } = await supabase
      .from("draft_transactions")
      .select(`
        *,
        draft_items (*)
      `)
      .eq("id", draftData.id)
      .single();

    res.status(201).json({
      success: true,
      message: "Draft berhasil disimpan",
      data: completeData
    });

  } catch (err) {
    console.error("❌ Save draft error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

/**
 * 📝 CONVERT draft to real transaction (checkout)
 */
app.post("/api/draft-transactions/:id/checkout", async (req, res) => {
  try {
    const { id } = req.params;
    const {
      user_id,
      user_qr_code,
      metode_bayar,
      payment_amount,
      change_amount,
      notes
    } = req.body;

    // Get draft data
    const { data: draftData, error: draftError } = await supabase
      .from("draft_transactions")
      .select(`
        *,
        draft_items (*)
      `)
      .eq("id", id)
      .single();

    if (draftError) throw draftError;
    if (!draftData) {
      return res.status(404).json({
        success: false,
        message: "Draft tidak ditemukan"
      });
    }

    // Create real transaction
    const { data: transaction, error: trxError } = await supabase
      .from("transactions")
      .insert([{
        user_id: user_id || null,
        user_qr_code: user_qr_code || null,
        user_membership_level: "Non-Member",
        outlet_id: draftData.outlet_id,
        outlet_name: draftData.outlet_name,
        service_type: draftData.service_type,
        capster_id: draftData.capster_id,
        capster_name: draftData.capster_name,
        metode_serving: draftData.metode_serving,
        no_meja: draftData.no_meja,
        metode_bayar,
        subtotal: draftData.subtotal,
        discount_percentage: draftData.discount_percentage,
        discount_amount: draftData.discount_amount,
        total_amount: draftData.total_amount,
        payment_amount,
        change_amount,
        status_bayar: true,
        paid_at: new Date().toISOString(),
        payment_id: metode_bayar !== "Cash" ? `PAY-${Date.now()}` : null,
        notes: notes || draftData.notes
      }])
      .select()
      .single();

    if (trxError) throw trxError;

    // Copy items to transaction_items
    const itemsToInsert = draftData.draft_items.map(item => ({
      transaction_id: transaction.id,
      inventory_id: item.inventory_id,
      item_name: item.item_name,
      item_type: item.item_type,
      quantity: item.quantity,
      unit_price: item.unit_price,
      subtotal: item.subtotal
    }));

    const { error: itemsError } = await supabase
      .from("transaction_items")
      .insert(itemsToInsert);

    if (itemsError) throw itemsError;

    // Update draft status to completed
    await supabase
      .from("draft_transactions")
      .update({ 
        status: 'completed',
        completed_at: new Date().toISOString()
      })
      .eq("id", id);

    // Get complete transaction data
    const { data: completeData } = await supabase
      .from("transactions")
      .select(`
        *,
        transaction_items (*)
      `)
      .eq("id", transaction.id)
      .single();

    res.json({
      success: true,
      message: "Checkout berhasil",
      data: completeData
    });

  } catch (err) {
    console.error("❌ Checkout draft error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

/**
 * 📝 DELETE draft transaction
 */
app.delete("/api/draft-transactions/:id", async (req, res) => {
  try {
    const { id } = req.params;

    // Delete akan cascade ke draft_items
    const { error } = await supabase
      .from("draft_transactions")
      .delete()
      .eq("id", id);

    if (error) throw error;

    res.json({
      success: true,
      message: `Draft dengan ID ${id} berhasil dihapus`
    });
  } catch (err) {
    console.error("❌ Delete draft error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

/**
 * 📝 BULK DELETE drafts (cleanup old drafts)
 */
app.delete("/api/draft-transactions/cleanup/old", async (req, res) => {
  try {
    const { days = 7 } = req.query; // Default: hapus draft > 7 hari
    
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - parseInt(days));

    const { data, error } = await supabase
      .from("draft_transactions")
      .delete()
      .eq("status", "draft")
      .lt("created_at", cutoffDate.toISOString())
      .select();

    if (error) throw error;

    res.json({
      success: true,
      message: `${data?.length || 0} draft lama berhasil dihapus`,
      deleted_count: data?.length || 0
    });
  } catch (err) {
    console.error("❌ Cleanup drafts error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

/**
 * 📊 GET draft statistics
 */
app.get("/api/draft-transactions/stats/summary", async (req, res) => {
  try {
    const { outlet_id } = req.query;
    
    let query = supabase
      .from("draft_transactions")
      .select("status, total_amount");
    
    if (outlet_id) query = query.eq("outlet_id", outlet_id);
    
    const { data, error } = await query;
    if (error) throw error;

    const stats = {
      total_drafts: data.length,
      draft_count: data.filter(d => d.status === 'draft').length,
      completed_count: data.filter(d => d.status === 'completed').length,
      total_value: data
        .filter(d => d.status === 'draft')
        .reduce((sum, d) => sum + (d.total_amount || 0), 0)
    };

    res.json({ success: true, data: stats });
  } catch (err) {
    console.error("❌ Draft stats error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});


// ==================== CASHIER SESSIONS API ====================

/**
 * 📊 GET all cashier sessions
 * Query params: outlet_id, status, start_date, end_date
 */
app.get("/api/cashier-sessions", async (req, res) => {
  try {
    const { outlet_id, status, start_date, end_date, limit = 50 } = req.query;
    
    let query = supabase
      .from("cashier_sessions")
      .select("*")
      .order("open_time", { ascending: false })
      .limit(parseInt(limit));
    
    if (outlet_id) query = query.eq("outlet_id", outlet_id);
    if (status) query = query.eq("status", status);
    if (start_date) query = query.gte("open_time", start_date);
    if (end_date) query = query.lte("open_time", end_date);
    
    const { data, error } = await query;
    if (error) throw error;
    
    res.json({ 
      success: true, 
      data: data || [],
      total: data?.length || 0
    });
  } catch (err) {
    console.error("❌ Get cashier sessions error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

/**
 * 📊 GET single cashier session by ID
 */
app.get("/api/cashier-sessions/:id", async (req, res) => {
  try {
    const { id } = req.params;
    
    const { data, error } = await supabase
      .from("cashier_sessions")
      .select("*")
      .eq("id", id)
      .single();
    
    if (error) throw error;
    
    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Cashier session tidak ditemukan"
      });
    }
    
    res.json({ success: true, data });
  } catch (err) {
    console.error("❌ Get cashier session error:", err);
    res.status(404).json({ success: false, message: "Session tidak ditemukan" });
  }
});

/**
 * 📊 GET active session by outlet
 * Digunakan untuk cek apakah outlet punya session yang masih open
 */
app.get("/api/cashier-sessions/active/:outlet_id", async (req, res) => {
  try {
    const { outlet_id } = req.params;
    
    const { data, error } = await supabase
      .from("cashier_sessions")
      .select("*")
      .eq("outlet_id", outlet_id)
      .eq("status", "open")
      .order("open_time", { ascending: false })
      .limit(1)
      .maybeSingle();
    
    if (error) throw error;
    
    res.json({ 
      success: true, 
      data: data,
      has_active_session: data !== null
    });
  } catch (err) {
    console.error("❌ Get active session error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

/**
 * 🔓 OPEN CASHIER - Create new session
 */
app.post("/api/cashier-sessions", async (req, res) => {
  try {
    const {
      outlet_id,
      outlet_name,
      cashier_id,
      cashier_name,
      opening_cash,
      notes
    } = req.body;

    // Validasi
    if (!outlet_id || !outlet_name || opening_cash === undefined) {
      return res.status(400).json({
        success: false,
        message: "Outlet ID, outlet name, dan opening cash wajib diisi"
      });
    }

    // Cek apakah outlet sudah ada session yang open
    const { data: existingSession, error: checkError } = await supabase
      .from("cashier_sessions")
      .select("id")
      .eq("outlet_id", outlet_id)
      .eq("status", "open")
      .maybeSingle();

    if (checkError) throw checkError;

    if (existingSession) {
      return res.status(400).json({
        success: false,
        message: "Outlet ini sudah memiliki session yang aktif. Tutup session terlebih dahulu."
      });
    }

    // Create new session
    const { data, error } = await supabase
      .from("cashier_sessions")
      .insert([{
        outlet_id,
        outlet_name,
        cashier_id,
        cashier_name,
        opening_cash: parseFloat(opening_cash),
        status: "open",
        notes,
        open_time: new Date().toISOString()
      }])
      .select()
      .single();

    if (error) throw error;

    res.status(201).json({
      success: true,
      message: "Cashier session berhasil dibuka",
      data
    });

  } catch (err) {
    console.error("❌ Open cashier error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

/**
 * 🔒 CLOSE CASHIER - Update session & calculate totals
 */
app.put("/api/cashier-sessions/:id/close", async (req, res) => {
  try {
    const { id } = req.params;
    const {
      closing_cash,
      total_sales,
      total_transactions,
      notes
    } = req.body;

    // Validasi
    if (closing_cash === undefined) {
      return res.status(400).json({
        success: false,
        message: "Closing cash wajib diisi"
      });
    }

    // Get session untuk validasi
    const { data: session, error: sessionError } = await supabase
      .from("cashier_sessions")
      .select("*")
      .eq("id", id)
      .single();

    if (sessionError) throw sessionError;
    if (!session) {
      return res.status(404).json({
        success: false,
        message: "Session tidak ditemukan"
      });
    }

    if (session.status === "closed") {
      return res.status(400).json({
        success: false,
        message: "Session ini sudah ditutup"
      });
    }

    // Update session
    const updates = {
      closing_cash: parseFloat(closing_cash),
      total_sales: parseFloat(total_sales || 0),
      total_transactions: parseInt(total_transactions || 0),
      status: "closed",
      close_time: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    if (notes) updates.notes = notes;

    const { data, error } = await supabase
      .from("cashier_sessions")
      .update(updates)
      .eq("id", id)
      .select()
      .single();

    if (error) throw error;

    res.json({
      success: true,
      message: "Cashier session berhasil ditutup",
      data
    });

  } catch (err) {
    console.error("❌ Close cashier error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

/**
 * 🔄 UPDATE cashier session (untuk edit notes, dll)
 */
app.put("/api/cashier-sessions/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const updates = {
      ...req.body,
      updated_at: new Date().toISOString()
    };

    // Jangan biarkan update field kritis
    delete updates.id;
    delete updates.created_at;
    delete updates.open_time;

    const { data, error } = await supabase
      .from("cashier_sessions")
      .update(updates)
      .eq("id", id)
      .select()
      .single();

    if (error) throw error;

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Session tidak ditemukan"
      });
    }

    res.json({
      success: true,
      message: "Session berhasil diupdate",
      data
    });

  } catch (err) {
    console.error("❌ Update session error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

/**
 * 🗑️ DELETE cashier session (soft delete - ubah status)
 */
app.delete("/api/cashier-sessions/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const { permanent = false } = req.query;

    if (permanent === 'true') {
      // Hard delete
      const { error } = await supabase
        .from("cashier_sessions")
        .delete()
        .eq("id", id);

      if (error) throw error;
    } else {
      // Soft delete - mark as closed if still open
      const { error } = await supabase
        .from("cashier_sessions")
        .update({ 
          status: "closed",
          close_time: new Date().toISOString()
        })
        .eq("id", id)
        .eq("status", "open");

      if (error) throw error;
    }

    res.json({
      success: true,
      message: `Session dengan ID ${id} berhasil dihapus`
    });

  } catch (err) {
    console.error("❌ Delete session error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

/**
 * 📊 GET cashier statistics
 */
app.get("/api/cashier-sessions/stats/summary", async (req, res) => {
  try {
    const { outlet_id, start_date, end_date } = req.query;
    
    let query = supabase
      .from("cashier_sessions")
      .select("*");
    
    if (outlet_id) query = query.eq("outlet_id", outlet_id);
    if (start_date) query = query.gte("open_time", start_date);
    if (end_date) query = query.lte("close_time", end_date);
    
    const { data, error } = await query;
    if (error) throw error;

    const stats = {
      total_sessions: data.length,
      open_sessions: data.filter(s => s.status === 'open').length,
      closed_sessions: data.filter(s => s.status === 'closed').length,
      total_sales: data
        .filter(s => s.status === 'closed')
        .reduce((sum, s) => sum + (s.total_sales || 0), 0),
      total_transactions: data
        .filter(s => s.status === 'closed')
        .reduce((sum, s) => sum + (s.total_transactions || 0), 0),
      average_sales: data.filter(s => s.status === 'closed').length > 0
        ? data.filter(s => s.status === 'closed')
            .reduce((sum, s) => sum + (s.total_sales || 0), 0) / 
          data.filter(s => s.status === 'closed').length
        : 0
    };

    res.json({ success: true, data: stats });
  } catch (err) {
    console.error("❌ Cashier stats error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

/**
 * 📊 GET sales by cashier session
 * Ambil transaksi dalam rentang waktu session
 */
app.get("/api/cashier-sessions/:id/transactions", async (req, res) => {
  try {
    const { id } = req.params;
    
    // Get session
    const { data: session, error: sessionError } = await supabase
      .from("cashier_sessions")
      .select("*")
      .eq("id", id)
      .single();
    
    if (sessionError) throw sessionError;
    if (!session) {
      return res.status(404).json({
        success: false,
        message: "Session tidak ditemukan"
      });
    }

    // Get transactions dalam periode session
    let query = supabase
      .from("transactions")
      .select("*")
      .eq("outlet_id", session.outlet_id)
      .gte("created_at", session.open_time);
    
    if (session.close_time) {
      query = query.lte("created_at", session.close_time);
    }
    
    const { data: transactions, error: trxError } = await query
      .order("created_at", { ascending: false });
    
    if (trxError) throw trxError;

    // Calculate summary
    const summary = {
      total_transactions: transactions.length,
      total_sales: transactions.reduce((sum, t) => sum + (t.total_amount || 0), 0),
      cash_transactions: transactions.filter(t => t.metode_bayar === 'Cash').length,
      non_cash_transactions: transactions.filter(t => t.metode_bayar !== 'Cash').length
    };

    res.json({
      success: true,
      session,
      summary,
      transactions
    });

  } catch (err) {
    console.error("❌ Get session transactions error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

/**
 * 📊 GET cashier report (detail closing)
 */
app.get("/api/cashier-sessions/:id/report", async (req, res) => {
  try {
    const { id } = req.params;
    
    // Get session
    const { data: session, error: sessionError } = await supabase
      .from("cashier_sessions")
      .select("*")
      .eq("id", id)
      .single();
    
    if (sessionError) throw sessionError;
    if (!session) {
      return res.status(404).json({
        success: false,
        message: "Session tidak ditemukan"
      });
    }

    // Get transactions
    let query = supabase
      .from("transactions")
      .select(`
        *,
        transaction_items(*)
      `)
      .eq("outlet_id", session.outlet_id)
      .gte("created_at", session.open_time);
    
    if (session.close_time) {
      query = query.lte("created_at", session.close_time);
    }
    
    const { data: transactions, error: trxError } = await query;
    if (trxError) throw trxError;

    // Calculate detailed report
    const report = {
      session_info: {
        id: session.id,
        outlet_name: session.outlet_name,
        cashier_name: session.cashier_name || 'N/A',
        open_time: session.open_time,
        close_time: session.close_time,
        duration_hours: session.close_time 
          ? Math.round((new Date(session.close_time) - new Date(session.open_time)) / (1000 * 60 * 60) * 100) / 100
          : null
      },
      cash_summary: {
        opening_cash: session.opening_cash,
        closing_cash: session.closing_cash,
        difference: session.closing_cash - session.opening_cash,
        expected_cash: session.opening_cash + transactions
          .filter(t => t.metode_bayar === 'Cash')
          .reduce((sum, t) => sum + (t.total_amount || 0), 0),
        cash_variance: session.closing_cash 
          ? session.closing_cash - (session.opening_cash + transactions
              .filter(t => t.metode_bayar === 'Cash')
              .reduce((sum, t) => sum + (t.total_amount || 0), 0))
          : null
      },
      sales_summary: {
        total_transactions: transactions.length,
        total_sales: transactions.reduce((sum, t) => sum + (t.total_amount || 0), 0),
        average_transaction: transactions.length > 0
          ? transactions.reduce((sum, t) => sum + (t.total_amount || 0), 0) / transactions.length
          : 0
      },
      payment_breakdown: {
        cash: {
          count: transactions.filter(t => t.metode_bayar === 'Cash').length,
          amount: transactions.filter(t => t.metode_bayar === 'Cash')
            .reduce((sum, t) => sum + (t.total_amount || 0), 0)
        },
        qris: {
          count: transactions.filter(t => t.metode_bayar === 'QRIS').length,
          amount: transactions.filter(t => t.metode_bayar === 'QRIS')
            .reduce((sum, t) => sum + (t.total_amount || 0), 0)
        },
        transfer: {
          count: transactions.filter(t => t.metode_bayar === 'Transfer Bank').length,
          amount: transactions.filter(t => t.metode_bayar === 'Transfer Bank')
            .reduce((sum, t) => sum + (t.total_amount || 0), 0)
        }
      },
      service_breakdown: {
        cafe: {
          count: transactions.filter(t => t.service_type === 'Cafe').length,
          amount: transactions.filter(t => t.service_type === 'Cafe')
            .reduce((sum, t) => sum + (t.total_amount || 0), 0)
        },
        barber: {
          count: transactions.filter(t => t.service_type === 'Barber').length,
          amount: transactions.filter(t => t.service_type === 'Barber')
            .reduce((sum, t) => sum + (t.total_amount || 0), 0)
        }
      },
      transactions: transactions
    };

    res.json({
      success: true,
      data: report
    });

  } catch (err) {
    console.error("❌ Get cashier report error:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

const PORT = 5000;
app.listen(PORT, () => console.log(`✅ Server running on http://localhost:${PORT}`));
