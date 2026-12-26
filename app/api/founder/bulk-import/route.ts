import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { authOptions } from '@/lib/auth/auth'
import { prisma } from '@/lib/db/prisma'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type Kind = 'missions' | 'dailyRewards' | 'inventoryItems' | 'titles' | 'frames' | 'bannerEffects' | 'chatBubbles'
function parseCsv(input: string): string[][] {
  const rows: string[][] = []
  let row: string[] = [], cell = '', quoted = false
  for (let i = 0; i < input.length; i++) {
    const char = input[i]
    if (char === '"') {
      if (quoted && input[i + 1] === '"') { cell += '"'; i++ }
      else quoted = !quoted
    } else if (char === ',' && !quoted) { row.push(cell.trim()); cell = '' }
    else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && input[i + 1] === '\n') i++
      row.push(cell.trim()); cell = ''
      if (row.some(value => value.length)) rows.push(row)
      row = []
    } else cell += char
  }
  if (quoted) throw new Error('CSV memiliki tanda kutip yang tidak berpasangan.')
  row.push(cell.trim())
  if (row.some(value => value.length)) rows.push(row)
  return rows
}
const bool = (value: string | undefined, fallback = false) => value === undefined || value === '' ? fallback : ['true','1','yes','ya'].includes(value.toLowerCase())
const number = (value: string | undefined) => value === '' || value === undefined ? NaN : Number(value)
const missionSchema = z.object({
  title:z.string().trim().min(3).max(100), description:z.string().trim().max(500).nullable(),
  type:z.enum(['DAILY','WEEKLY','SPECIAL']), requirement:z.number().int().min(1).max(1000000),
  rewardCoins:z.number().int().min(0).max(100000000), rewardExp:z.number().int().min(0).max(100000000),
  rewardItem:z.string().trim().max(128).nullable(), rewardFrame:z.string().trim().max(128).nullable(),
  rewardTitle:z.string().trim().max(128).nullable(), rewardBanner:z.string().trim().max(128).nullable(), isActive:z.boolean(),
})
const dailySchema = z.object({day:z.number().int().min(1).max(7),coins:z.number().int().min(0).max(100000000),exp:z.number().int().min(0).max(100000000),item:z.string().trim().max(128).nullable(),frame:z.string().trim().max(128).nullable(),title:z.string().trim().max(128).nullable(),banner:z.string().trim().max(128).nullable()})
const inventorySchema = z.object({name:z.string().trim().min(2).max(80),description:z.string().trim().max(300).nullable(),type:z.string().trim().min(2).max(40),itemId:z.string().trim().max(191).nullable(),value:z.string().trim().max(500).nullable(),price:z.number().int().min(0).max(100000000),isAvailable:z.boolean(),isTransferable:z.boolean()})
const titleSchema = z.object({name:z.string().trim().min(2).max(80),description:z.string().trim().max(300).nullable(),color:z.string().trim().max(32).nullable(),price:z.number().int().min(0).max(100000000),isAvailable:z.boolean()})
const frameSchema = z.object({name:z.string().trim().min(2).max(80),description:z.string().trim().max(300).nullable(),category:z.string().trim().min(2).max(40),price:z.number().int().min(0).max(100000000),isAvailable:z.boolean()})
const styleSchema = z.object({name:z.string().trim().min(2).max(80),description:z.string().trim().max(300).nullable(),style:z.string().trim().min(2).max(40),price:z.number().int().min(0).max(100000000),isAvailable:z.boolean()})

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) return NextResponse.json({success:false,message:'Silakan login terlebih dahulu.'},{status:401})
    const user = await prisma.user.findUnique({where:{id:session.user.id},select:{role:true,isBanned:true,userRoles:{select:{role:true}}}})
    const roles = new Set([...(user ? [user.role] : []),...(user?.userRoles.map(item=>item.role) ?? [])])
    if (!user || user.isBanned || !roles.has('FOUNDER')) return NextResponse.json({success:false,message:'Bulk Import hanya dapat digunakan Founder.'},{status:403})
    const body = await req.json()
    const kind = body?.kind as Kind
    if (!['missions','dailyRewards','inventoryItems','titles','frames','bannerEffects','chatBubbles'].includes(kind)) return NextResponse.json({success:false,message:'Kategori import tidak dikenal.'},{status:400})
    if (typeof body?.csv !== 'string' || body.csv.length > 1024 * 1024) return NextResponse.json({success:false,message:'File CSV wajib diisi dan maksimal 1 MB.'},{status:400})
    const parsedRows = parseCsv(body.csv)
    if (parsedRows.length < 2) return NextResponse.json({success:false,message:'CSV belum memiliki baris data.'},{status:400})
    if (parsedRows.length > 501) return NextResponse.json({success:false,message:'Maksimal 500 baris per batch.'},{status:400})
    const headers = parsedRows[0].map(value=>value.replace(/^\uFEFF/,''))
    const expected = kind === 'missions' ? ['title','description','type','requirement','rewardCoins','rewardExp','rewardItem','rewardFrame','rewardTitle','rewardBanner','isActive'] : kind === 'dailyRewards' ? ['day','coins','exp','item','frame','title','banner'] : kind === 'inventoryItems' ? ['name','description','type','itemId','value','price','isAvailable','isTransferable'] : kind === 'titles' ? ['name','description','color','price','isAvailable'] : kind === 'frames' ? ['name','description','category','price','isAvailable'] : ['name','description','style','price','isAvailable']
    if (headers.length !== expected.length || expected.some((header,index)=>headers[index]!==header)) return NextResponse.json({success:false,message:`Header CSV tidak sesuai. Gunakan template kategori ${kind}.`},{status:400})
    const issues: string[] = []
    const records = parsedRows.slice(1).map((values,index)=>{
      if(values.length!==headers.length){issues.push(`Baris ${index+2}: jumlah kolom tidak sesuai.`);return null}
      const raw = Object.fromEntries(headers.map((header,i)=>[header,values[i]]))
      const nullable = (key:string) => raw[key] ? raw[key] : null
      const value = kind==='missions' ? {title:raw.title,description:nullable('description'),type:raw.type,requirement:number(raw.requirement),rewardCoins:number(raw.rewardCoins),rewardExp:number(raw.rewardExp),rewardItem:nullable('rewardItem'),rewardFrame:nullable('rewardFrame'),rewardTitle:nullable('rewardTitle'),rewardBanner:nullable('rewardBanner'),isActive:bool(raw.isActive,true)} : kind==='dailyRewards' ? {day:number(raw.day),coins:number(raw.coins),exp:number(raw.exp),item:nullable('item'),frame:nullable('frame'),title:nullable('title'),banner:nullable('banner')} : kind==='inventoryItems' ? {name:raw.name,description:nullable('description'),type:raw.type,itemId:nullable('itemId'),value:nullable('value'),price:number(raw.price),isAvailable:bool(raw.isAvailable),isTransferable:bool(raw.isTransferable)} : kind==='titles' ? {name:raw.name,description:nullable('description'),color:nullable('color'),price:number(raw.price),isAvailable:bool(raw.isAvailable)} : kind==='frames' ? {name:raw.name,description:nullable('description'),category:raw.category,price:number(raw.price),isAvailable:bool(raw.isAvailable)} : {name:raw.name,description:nullable('description'),style:raw.style,price:number(raw.price),isAvailable:bool(raw.isAvailable)}
      const schema = kind==='missions' ? missionSchema : kind==='dailyRewards' ? dailySchema : inventorySchema
      const checked = schema.safeParse(value)
      if(!checked.success){issues.push(`Baris ${index+2}: ${checked.error.issues[0]?.message || 'Data tidak valid.'}`);return null}
      return checked.data
    })
    if(issues.length) return NextResponse.json({success:false,message:'Validasi gagal. Tidak ada data yang disimpan.',errors:issues.slice(0,30)},{status:400})
    const data = records.filter(Boolean) as any[]
    if(kind==='dailyRewards' && new Set(data.map(row=>row.day)).size!==data.length) return NextResponse.json({success:false,message:'Nomor hari tidak boleh berulang dalam satu file.'},{status:400})
    const ids = kind==='missions' ? data.flatMap(row=>[row.rewardItem,row.rewardFrame,row.rewardTitle,row.rewardBanner]).filter(Boolean) : kind==='dailyRewards' ? data.flatMap(row=>[row.item,row.frame,row.title,row.banner]).filter(Boolean) : []
    if(ids.length){
      const [items,frames,titles,banners]=await Promise.all([prisma.inventoryItem.findMany({where:{id:{in:ids}},select:{id:true}}),prisma.avatarFrame.findMany({where:{id:{in:ids}},select:{id:true}}),prisma.title.findMany({where:{id:{in:ids}},select:{id:true}}),prisma.profileBanner.findMany({where:{id:{in:ids}},select:{id:true}})])
      const valid=new Set([...items,...frames,...titles,...banners].map(item=>item.id))
      const missing=ids.filter(id=>!valid.has(id))
      if(missing.length) return NextResponse.json({success:false,message:'Ada ID hadiah yang tidak ditemukan. Periksa kembali kolom ID hadiah.'},{status:400})
    }
    const result = await prisma.$transaction(async tx=>{
      let imported=0,skipped=0
      for(const row of data){
        if(kind==='dailyRewards'){
          const existing=await tx.dailyReward.findFirst({where:{day:row.day},orderBy:{createdAt:'asc'}})
          if(existing) await tx.dailyReward.update({where:{id:existing.id},data:row})
          else await tx.dailyReward.create({data:row})
          imported++
        } else if(kind==='missions'){
          const duplicate=await tx.mission.findFirst({where:{title:row.title,type:row.type},select:{id:true}})
          if(duplicate){skipped++;continue}
          const created=await tx.mission.create({data:row})
          await tx.auditLog.create({data:{userId:session.user.id,action:'MISSION_CREATED',targetType:'MISSION',targetId:created.id,details:{title:created.title,type:created.type,source:'BULK_IMPORT'}}})
          imported++
        } else {
          const duplicate=await tx.inventoryItem.findFirst({where:{name:row.name,type:row.type},select:{id:true}})
          if(duplicate){skipped++;continue}
          const created=await tx.inventoryItem.create({data:row})
          await tx.auditLog.create({data:{userId:session.user.id,action:'INVENTORY_ITEM_CREATED',targetType:'INVENTORY_ITEM',targetId:created.id,details:{name:created.name,type:created.type,source:'BULK_IMPORT'}}})
          imported++
        }
      }
      await tx.auditLog.create({data:{userId:session.user.id,action:'BULK_IMPORT_COMPLETED',targetType:'BULK_IMPORT',targetId:kind,details:{kind,imported,skipped,rowCount:data.length}}})
      return {imported,skipped}
    })
    return NextResponse.json({success:true,message:'Import selesai.',...result})
  } catch(error) {
    console.error('FOUNDER_BULK_IMPORT_ERROR:',error)
    return NextResponse.json({success:false,message:error instanceof Error && error.message.includes('kutip') ? error.message : 'Import gagal. Tidak ada batch yang berhasil diselesaikan.'},{status:500})
  }
}
