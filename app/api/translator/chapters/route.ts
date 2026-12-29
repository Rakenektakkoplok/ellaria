import { NextResponse } from 'next/server'

// Chapter creation belongs to Creator Studio. Translators work on
// TranslationAssignment records and must not create source chapters or
// store translated text in ChapterImage URL fields.
export async function POST() {
  return NextResponse.json(
    {
      success: false,
      code: 'TRANSLATOR_CHAPTER_CREATION_DEPRECATED',
      message:
        'Pembuatan chapter hanya tersedia melalui Creator Studio. Untuk menerjemahkan, buka tugas di Translator Studio.',
    },
    {
      status: 410,
      headers: { 'Cache-Control': 'private, no-store, max-age=0' },
    }
  )
}
