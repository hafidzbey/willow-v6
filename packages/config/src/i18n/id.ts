import type { Messages } from './en'

/**
 * Indonesian — first-class from Phase 1, because the first design partners are Indonesian teams.
 * The tagline is deliberately not translated (Brand §37).
 *
 * Typed against `Messages`, so an English key added without an Indonesian counterpart is a
 * compile error rather than an English string leaking into an Indonesian screen.
 */
export const id: Messages = {
  common: {
    continue: 'Lanjut',
    send: 'Kirim',
    create: 'Buat',
    join: 'Gabung',
    cancel: 'Batal',
    retry: 'Coba lagi',
    delete: 'Hapus',
  },
  auth: {
    phoneTitle: 'Berapa nomor kamu?',
    phoneSubtitle: 'Kami kirim kode lewat SMS untuk memastikan ini kamu.',
    codeTitle: 'Masukkan kode',
    codeSubtitle: 'Dikirim ke {phone}',
    resend: 'Kirim kode baru',
    resendIn: 'Kode baru bisa diminta dalam {seconds} detik',
    invalidPhone: 'Nomornya sepertinya keliru. Periksa kode negara lalu coba lagi.',
    invalidCode: 'Kode tidak cocok. Sisa {attempts} percobaan.',
    expiredCode: 'Kode sudah kedaluwarsa. Minta kode baru.',
    tooManyAttempts: 'Terlalu banyak percobaan. Minta kode baru untuk lanjut.',
    rateLimited: 'Kamu sudah meminta beberapa kode. Coba lagi dalam {minutes} menit.',
  },
  profile: {
    nameTitle: 'Mau dipanggil apa?',
    namePlaceholder: 'Nama kamu',
    photoAdd: 'Tambah foto',
    bioPlaceholder: 'Sampaikan yang penting.',
  },
  contacts: {
    permissionTitle: 'Temukan orang yang sudah kamu kenal',
    permissionBody:
      'Willow mengecek kontak mana yang sudah di sini. Buku alamat kamu tetap di ponselmu.',
    allow: 'Izinkan kontak',
    skip: 'Nanti saja',
    empty: 'Belum ada kontak di sini. Undang seseorang untuk mulai.',
    onWillow: 'Di Willow',
    invite: 'Undang',
  },
  chats: {
    empty: 'Sampaikan yang penting.',
    emptySubtitle: 'Mulai percakapan, dan Willow yang mengikutinya.',
    typing: 'sedang mengetik…',
    typingMany: '{count} orang sedang mengetik…',
    you: 'Kamu',
  },
  ai: {
    catchUp: 'Ringkas',
    askWillow: 'Tanya Willow',
    thinking: 'Membaca percakapan…',
    catchUpEmpty: 'Tidak ada yang baru sejak terakhir kamu lihat.',
    noAnswer: 'Saya tidak menemukan itu di percakapan ini.',
    sources: 'Sumber',
    viewSource: 'Buka pesan',
    decisions: 'Keputusan',
    actions: 'Tindakan',
    deadlines: 'Tenggat',
    confirmReminder: 'Buat pengingat ini?',
    confirmTask: 'Buat tugas ini?',
    intro:
      'Saya Willow. Saya membaca percakapan ini supaya kamu tidak perlu menggulirnya. Tanya apa saja tentang isinya — saya hanya melihat apa yang kamu lihat.',
  },
  work: {
    title: 'Kerja',
    tasksEmpty: 'Belum ada tindakan terbuka. Willow akan mencatatnya begitu muncul.',
    assignedToYou: 'Ditugaskan ke kamu',
    dueToday: 'Jatuh tempo hari ini',
    overdue: 'Terlambat',
  },
  errors: {
    offline: 'Kamu sedang offline. Pesan terkirim saat koneksi kembali.',
    sendFailed: 'Pesan itu gagal terkirim. Ketuk untuk coba lagi.',
    generic: 'Ada masalah di sisi kami. Coba lagi sebentar.',
    notFound: 'Ini sudah tidak ada.',
    forbidden: 'Kamu tidak punya akses ke sini.',
  },
}
