// =====================================================================
//  FATEH POS — TETAPAN SAMBUNGAN
//  Isi dua nilai dari Supabase: Project Settings → API (atau "Data API").
//  Kalau dibiarkan kosong, app jalan dalam MOD DEMO (data dalam phone sahaja).
// =====================================================================
window.FATEH_CONFIG = {
  url: "https://nizyqsethqnohfibwxfy.supabase.co/rest/v1/",        // cth: "https://abcd1234.supabase.co"
  anonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5penlxc2V0aHFub2hmaWJ3eGZ5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcwMDc0NTgsImV4cCI6MjExMjU4MzQ1OH0.QQvPSjlJmi3dvZ2pWv-P5Zb9u2c8KF253lugCjZaxoE",    // "anon public" / "publishable" key (BUKAN service_role)
  emailDomain: "fatehpos.app",   // jangan ubah selepas staff pertama dicipta
  shopName: "Fateh Crispy Station"
};
