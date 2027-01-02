import { NextResponse } from 'next/server'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
export const dynamic = 'force-dynamic'
export async function GET(_req:Request,{params}:{params:Promise<{username:string}>}) {
 return withRuntimePrisma(async (db) => {
 try {
  const {username}=await params
  const owner=await db.user.findUnique({where:{username:decodeURIComponent(username)},select:{id:true,isBanned:true}})
  if(!owner||owner.isBanned)return NextResponse.json({success:false,highlights:[]},{status:404,headers:{'Cache-Control':'no-store'}})
  const highlights=await db.storyHighlight.findMany({
   where:{userId:owner.id,items:{some:{story:{visibility:'PUBLIC'}}}},
   orderBy:{updatedAt:'desc'},take:20,
   select:{id:true,title:true,items:{where:{story:{visibility:'PUBLIC'}},orderBy:{position:'asc'},take:30,select:{story:{select:{id:true,mediaUrl:true,mediaType:true,caption:true,createdAt:true}}}}}
  })
  return NextResponse.json({success:true,highlights},{headers:{'Cache-Control':'public, max-age=30, stale-while-revalidate=60'}})
 }catch(error){console.error('GET PROFILE HIGHLIGHTS ERROR:',error);return NextResponse.json({success:false,highlights:[]},{status:500,headers:{'Cache-Control':'no-store'}})}
 })
}
