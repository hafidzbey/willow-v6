export type RouteGroup =
  | 'Onboarding'
  | 'Messenger'
  | 'Calls'
  | 'Workspace'
  | 'Projects'
  | 'Office'
  | 'AI'
  | 'Account'
  | 'Membership Beta'

export interface RouteItem {
  id: string
  group: RouteGroup
  title: string
  subtitle: string
}

export const ROUTE_GROUPS: RouteGroup[] = [
  'Onboarding',
  'Messenger',
  'Calls',
  'Workspace',
  'Projects',
  'Office',
  'AI',
  'Account',
  'Membership Beta',
]

export const ALL_ROUTES: RouteItem[] = [
  // 1. Onboarding (10)
  { id: 'Welcome', group: 'Onboarding', title: 'Welcome', subtitle: 'Layar pembuka Willow Messenger' },
  { id: 'Phone number', group: 'Onboarding', title: 'Phone number', subtitle: 'Masuk dengan nomor telepon +62' },
  { id: 'OTP', group: 'Onboarding', title: 'OTP', subtitle: 'Verifikasi kode 6 digit' },
  { id: 'Profile setup', group: 'Onboarding', title: 'Profile setup', subtitle: 'Atur nama, foto & @username' },
  { id: 'Sync contacts', group: 'Onboarding', title: 'Sync contacts', subtitle: 'Temukan kontak di Willow' },
  { id: 'Account recovery', group: 'Onboarding', title: 'Account recovery', subtitle: 'Pemulihan akun & kunci enkripsi' },
  { id: 'Change number', group: 'Onboarding', title: 'Change number', subtitle: 'Ganti nomor telepon terdaftar' },
  { id: 'Two-step verification', group: 'Onboarding', title: 'Two-step verification', subtitle: 'PIN keamanan 2 langkah' },
  { id: 'Restore backup', group: 'Onboarding', title: 'Restore backup', subtitle: 'Pulihkan riwayat chat & media' },
  { id: 'QR login', group: 'Onboarding', title: 'QR login', subtitle: 'Tautkan perangkat via kode QR' },

  // 2. Messenger (17)
  { id: 'Chats', group: 'Messenger', title: 'Chats', subtitle: 'Kotak masuk obrolan utama' },
  { id: 'Willow assistant', group: 'Messenger', title: 'Willow assistant', subtitle: 'Menu cepat asisten & rekam' },
  { id: 'New chat', group: 'Messenger', title: 'New chat', subtitle: 'Mulai obrolan personal atau grup' },
  { id: 'Personal chat', group: 'Messenger', title: 'Personal chat', subtitle: 'Percakapan 1-on-1 terenkripsi' },
  { id: 'Group chat', group: 'Messenger', title: 'Group chat', subtitle: 'Percakapan tim & kolaborasi' },
  { id: 'Private room', group: 'Messenger', title: 'Private room', subtitle: 'Ruang privat bebas pemrosesan AI' },
  { id: 'Message actions', group: 'Messenger', title: 'Message actions', subtitle: 'Balas, reaksi, sematkan, jadi tugas' },
  { id: 'Create group', group: 'Messenger', title: 'Create group', subtitle: 'Buat grup baru & undang anggota' },
  { id: 'Contact info', group: 'Messenger', title: 'Contact info', subtitle: 'Detail profil & media bersama' },
  { id: 'Group info', group: 'Messenger', title: 'Group info', subtitle: 'Anggota, izin & pengaturan grup' },
  { id: 'Archived chats', group: 'Messenger', title: 'Archived chats', subtitle: 'Obrolan yang diarsipkan' },
  { id: 'Starred messages', group: 'Messenger', title: 'Starred messages', subtitle: 'Pesan penting berbintang' },
  { id: 'Shared media', group: 'Messenger', title: 'Shared media', subtitle: 'Galeri foto, video & dokumen' },
  { id: 'Attachments', group: 'Messenger', title: 'Attachments', subtitle: 'Kirim file, lokasi & kontak' },
  { id: 'Camera', group: 'Messenger', title: 'Camera', subtitle: 'Ambil foto atau video langsung' },
  { id: 'Poll', group: 'Messenger', title: 'Poll', subtitle: 'Voting cepat di dalam obrolan' },
  { id: 'Search', group: 'Messenger', title: 'Search', subtitle: 'Pencarian pesan lintas ruang' },

  // 3. Calls (7)
  { id: 'Calls', group: 'Calls', title: 'Calls', subtitle: 'Riwayat & daftar panggilan' },
  { id: 'Incoming call', group: 'Calls', title: 'Incoming call', subtitle: 'Panggilan masuk layar penuh' },
  { id: 'Voice call', group: 'Calls', title: 'Voice call', subtitle: 'Panggilan suara HD + Noise NC' },
  { id: 'Video call', group: 'Calls', title: 'Video call', subtitle: 'Stream Video + Screen Share + HLS' },
  { id: 'Group call', group: 'Calls', title: 'Group call', subtitle: 'Rapat video multi-peserta' },
  { id: 'Call participants', group: 'Calls', title: 'Call participants', subtitle: 'Kelola peserta & mikrofon' },
  { id: 'Voice note', group: 'Calls', title: 'Voice note', subtitle: 'Rekam pesan suara & transkrip' },

  // 4. Workspace (15)
  { id: 'Workspaces', group: 'Workspace', title: 'Workspaces', subtitle: 'Daftar workspace organisasi' },
  { id: 'Activate workspace', group: 'Workspace', title: 'Activate workspace', subtitle: 'Ubah obrolan jadi AI Workspace' },
  { id: 'Workspace home', group: 'Workspace', title: 'Workspace home', subtitle: 'Ringkasan aktivitas workspace' },
  { id: 'Members', group: 'Workspace', title: 'Members', subtitle: 'Daftar anggota inti & tamu' },
  { id: 'Roles', group: 'Workspace', title: 'Roles', subtitle: 'Admin, Anggota Inti, Tamu' },
  { id: 'AI consent', group: 'Workspace', title: 'AI consent', subtitle: 'Persetujuan eksplisit AI ruang kerja' },
  { id: 'Catch Up', group: 'Workspace', title: 'Catch Up', subtitle: 'Ringkasan cepat pesan terlewat' },
  { id: 'Decisions', group: 'Workspace', title: 'Decisions', subtitle: 'Catatan keputusan tim' },
  { id: 'Memory', group: 'Workspace', title: 'Memory', subtitle: 'Memori konteks workspace' },
  { id: 'Meetings', group: 'Workspace', title: 'Meetings', subtitle: 'Jadwal rapat & notulen' },
  { id: 'Record conversation', group: 'Workspace', title: 'Record conversation', subtitle: 'Rekam audio untuk Notulen AI' },
  { id: 'Meeting minutes', group: 'Workspace', title: 'Meeting minutes', subtitle: 'Action Plan, Ringkasan, Mind Map' },
  { id: 'Announcements', group: 'Workspace', title: 'Announcements', subtitle: 'Pengumuman resmi workspace' },
  { id: 'Activity log', group: 'Workspace', title: 'Activity log', subtitle: 'Log audit aktivitas anggota' },
  { id: 'Directory', group: 'Workspace', title: 'Directory', subtitle: 'Direktori kontak perusahaan' },

  // 5. Projects (14)
  { id: 'My day', group: 'Projects', title: 'My day', subtitle: 'Fokus tugas hari ini' },
  { id: 'Smart follow-up', group: 'Projects', title: 'Smart follow-up', subtitle: 'Pengingat tindak lanjut otomatis' },
  { id: 'Board', group: 'Projects', title: 'Board', subtitle: 'Papan Kanban 4 kolom' },
  { id: 'Task list', group: 'Projects', title: 'Task list', subtitle: 'Daftar tugas terstruktur' },
  { id: 'Task detail', group: 'Projects', title: 'Task detail', subtitle: 'Checklist, PIC, tenggat & bukti' },
  { id: 'New task', group: 'Projects', title: 'New task', subtitle: 'Buat tugas baru dengan prioritas' },
  { id: 'Calendar', group: 'Projects', title: 'Calendar', subtitle: 'Tampilan kalender bulanan' },
  { id: 'Gantt', group: 'Projects', title: 'Gantt', subtitle: 'Timeline proyek & dependensi' },
  { id: 'Approvals', group: 'Projects', title: 'Approvals', subtitle: 'Persetujuan hasil tugas oleh reviewer' },
  { id: 'Analytics', group: 'Projects', title: 'Analytics', subtitle: 'Statistik penyelesaian sprint' },
  { id: 'Workload', group: 'Projects', title: 'Workload', subtitle: 'Distribusi beban kerja tim' },
  { id: 'Automation rules', group: 'Projects', title: 'Automation rules', subtitle: 'Otomasi alur kerja If-Then' },
  { id: 'Portfolio', group: 'Projects', title: 'Portfolio', subtitle: 'Ikhtisar seluruh proyek aktif' },
  { id: 'Forms', group: 'Projects', title: 'Forms', subtitle: 'Formulir pengumpulan data tim' },

  // 6. Office (12)
  { id: 'Drive', group: 'Office', title: 'Drive', subtitle: 'Penyimpanan file workspace' },
  { id: 'Docs', group: 'Office', title: 'Docs', subtitle: 'Editor dokumen kolaboratif' },
  { id: 'Sheets', group: 'Office', title: 'Sheets', subtitle: 'Spreadsheet & tabel anggaran' },
  { id: 'Slides', group: 'Office', title: 'Slides', subtitle: 'Presentasi deck tim' },
  { id: 'File history', group: 'Office', title: 'File history', subtitle: 'Riwayat versi dokumen' },
  { id: 'File sharing', group: 'Office', title: 'File sharing', subtitle: 'Atur hak akses & tautan berbagi' },
  { id: 'File comments', group: 'Office', title: 'File comments', subtitle: 'Komentar & ulasan dokumen' },
  { id: 'PDF viewer', group: 'Office', title: 'PDF viewer', subtitle: 'Pratinjau dokumen PDF' },
  { id: 'Templates', group: 'Office', title: 'Templates', subtitle: 'Template dokumen siap pakai' },
  { id: 'Import export', group: 'Office', title: 'Import export', subtitle: 'Ekspor & impor DOCX/XLSX/PDF' },
  { id: 'Presentation mode', group: 'Office', title: 'Presentation mode', subtitle: 'Tampilan slide layar penuh' },
  { id: 'Scanner', group: 'Office', title: 'Scanner', subtitle: 'Pindai dokumen dari kamera' },

  // 7. AI (10)
  { id: 'Ask Willow', group: 'AI', title: 'Ask Willow', subtitle: 'Tanya jawab konteks ruang kerja' },
  { id: 'Ask history', group: 'AI', title: 'Ask history', subtitle: 'Riwayat pertanyaan ke Ask Willow' },
  { id: 'Workbuddy', group: 'AI', title: 'Workbuddy', subtitle: 'Ekstrak tugas otomatis dari chat' },
  { id: 'AI run', group: 'AI', title: 'AI run', subtitle: 'Eksekusi alur kerja AI' },
  { id: 'AI review', group: 'AI', title: 'AI review', subtitle: 'Tinjau hasil sebelum disimpan' },
  { id: 'AI history', group: 'AI', title: 'AI history', subtitle: 'Riwayat pemrosesan AI' },
  { id: 'AI schedules', group: 'AI', title: 'AI schedules', subtitle: 'Jadwal ringkasan harian WITA' },
  { id: 'AI connectors', group: 'AI', title: 'AI connectors', subtitle: 'Koneksi kalender & layanan eksternal' },
  { id: 'AI settings', group: 'AI', title: 'AI settings', subtitle: 'Kontrol privasi & model AI' },
  { id: 'AI usage', group: 'AI', title: 'AI usage', subtitle: 'Pemakaian kuota menit Notulen AI' },

  // 8. Account (10)
  { id: 'Profile', group: 'Account', title: 'Profile', subtitle: 'Profil, status & kode QR saya' },
  { id: 'Privacy', group: 'Account', title: 'Privacy', subtitle: 'Kontrol privasi & blokir' },
  { id: 'Notifications', group: 'Account', title: 'Notifications', subtitle: 'Preferensi notifikasi pesan & tugas' },
  { id: 'Devices', group: 'Account', title: 'Devices', subtitle: 'Perangkat tertaut & sesi Matrix' },
  { id: 'Billing', group: 'Account', title: 'Billing', subtitle: 'Paket & Kuota (Gratis / Pro / Team)' },
  { id: 'Checkout', group: 'Account', title: 'Checkout', subtitle: 'Konfirmasi berlangganan paket' },
  { id: 'Payment history', group: 'Account', title: 'Payment history', subtitle: 'Riwayat transaksi & pulihkan pembelian' },
  { id: 'Storage', group: 'Account', title: 'Storage', subtitle: 'Penggunaan cache & media lokal' },
  { id: 'Appearance', group: 'Account', title: 'Appearance', subtitle: 'Tema, wallpaper chat & ukuran teks' },
  { id: 'Support', group: 'Account', title: 'Support', subtitle: 'Bantuan, FAQ & laporan kendala' },

  // 9. Membership Beta V4 Contextual Routes (12)
  { id: 'Undangan grup', group: 'Membership Beta', title: 'Undangan grup', subtitle: 'Gabung grup sebagai tamu gratis' },
  { id: 'Login undangan', group: 'Membership Beta', title: 'Login undangan', subtitle: 'Verifikasi nomor & masuk ke grup' },
  { id: 'Notulen dibagikan', group: 'Membership Beta', title: 'Notulen dibagikan', subtitle: 'Baca hasil notulen via share ACL' },
  { id: 'Rekaman tersimpan', group: 'Membership Beta', title: 'Rekaman tersimpan', subtitle: 'Daftar rekaman lokal & status' },
  { id: 'Periksa kuota', group: 'Membership Beta', title: 'Periksa kuota', subtitle: 'Cek saldo sebelum proses Notulen AI' },
  { id: 'Status notulen', group: 'Membership Beta', title: 'Status notulen', subtitle: 'Mengunggah → Antrean → Siap ditinjau' },
  { id: 'Kuota tidak cukup', group: 'Membership Beta', title: 'Kuota tidak cukup', subtitle: 'Simpan rekaman atau lihat paket' },
  { id: 'Pengaturan Team', group: 'Membership Beta', title: 'Pengaturan Team', subtitle: '5/5 kursi inti & kuota bersama' },
  { id: 'Pilihan paket', group: 'Membership Beta', title: 'Pilihan paket', subtitle: 'Bandingkan Gratis, Pro & Team' },
  { id: 'Status pembayaran', group: 'Membership Beta', title: 'Status pembayaran', subtitle: 'Verifikasi server & pulihkan pembelian' },
  { id: 'Kelola paket', group: 'Membership Beta', title: 'Kelola paket', subtitle: 'Status aktif & riwayat tagihan' },
  { id: 'Batalkan paket', group: 'Membership Beta', title: 'Batalkan paket', subtitle: 'Jadwalkan pembatalan akhir periode' },
]
