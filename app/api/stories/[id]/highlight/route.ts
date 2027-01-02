import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { isActiveUser } from '@/lib/users/is-active-user'
export const dynamic = 'force-dynamic'
const headers = { 'Cache-Control': 'private, no-store, max-age=0' }

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return withRuntimePrisma(async (db) => {
 try {
  const session = await getServerSession(createAuthOptions(db))
  const userId = session?.user?.id
  if (!userId) return NextResponse.json({success:false,message:'Silakan login.'},{status:401,headers})
  if (!(await isActiveUser(userId, db))) return NextResponse.json({success:false,message:'Akun tidak aktif.'},{status:403,headers})
  const {id}=await params
  let body: unknown
  try { body=await req.json() } catch { return NextResponse.json({success:false,message:'Data tidak valid.'},{status:400,headers}) }
  const title=body && typeof body==='object' && 'title' in body && typeof body.title==='string' ? body.title.trim().slice(0,32) : ''
  if(!title) return NextResponse.json({success:false,message:'Nama Highlight wajib diisi.'},{status:400,headers})
  const story=await db.story.findFirst({where:{id,userId,isArchived:true,visibility:'PUBLIC'},select:{id:true}})
  if(!story) return NextResponse.json({success:false,message:'Hanya Story arsip milikmu yang berstatus Publik yang dapat ditambahkan ke Highlight.'},{status:404,headers})
  const highlight=await db.storyHighlight.upsert({where:{userId_title:{userId,title}},create:{userId,title},update:{},select:{id:true,title:true}})
  const existing=await db.storyHighlightItem.findUnique({where:{highlightId_storyId:{highlightId:highlight.id,storyId:story.id}},select:{id:true}})
  if(!existing){const position=await db.storyHighlightItem.count({where:{highlightId:highlight.id}});await db.storyHighlightItem.create({data:{highlightId:highlight.id,storyId:story.id,position}})}
  return NextResponse.json({success:true,highlight,message:'Story berhasil ditambahkan ke Highlight.'},{headers})
 } catch(error){console.error('ADD STORY HIGHLIGHT ERROR:',error);return NextResponse.json({success:false,message:'Gagal menambahkan Story ke Highlight.'},{status:500,headers})}
  })
}
