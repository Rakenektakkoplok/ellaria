import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { Prisma } from '@prisma/client'
import { createAuthOptions } from '@/lib/auth/auth'
import { withRuntimePrisma } from '@/lib/db/cloudflare'
import { getCoinBalance, hasUnlimitedCoins } from '@/lib/coins/wallet.service'
import { isActiveUser } from '@/lib/users/is-active-user'

export const dynamic = 'force-dynamic'

export async function GET() {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))
    if (!session?.user?.id) return NextResponse.json({ success: false, message: 'Silakan login.' }, { status: 401 })
    const userId = session.user.id
    if (!(await isActiveUser(userId, db))) return NextResponse.json({ success: false, message: 'Akun tidak dapat berbelanja.' }, { status: 403 })
    const isUnlimited = await hasUnlimitedCoins(userId, db)
    const [frames, titles, banners, bannerEffects, chatBubbles, items, ownedFrames, ownedTitles, ownedBanners, ownedBannerEffects, ownedChatBubbles, ownedItems, balance] = await Promise.all([
      db.avatarFrame.findMany({ where: isUnlimited ? {} : { isAvailable: true }, orderBy: [{ price: 'asc' }, { createdAt: 'desc' }] }),
      db.title.findMany({ where: isUnlimited ? {} : { isAvailable: true }, orderBy: [{ price: 'asc' }, { createdAt: 'desc' }] }),
      db.profileBanner.findMany({ where: isUnlimited ? {} : { isAvailable: true }, orderBy: [{ price: 'asc' }, { createdAt: 'desc' }] }),
      db.bannerEffect.findMany({ where: isUnlimited ? {} : { isAvailable: true }, orderBy: [{ price: 'asc' }, { createdAt: 'desc' }] }),
      db.chatBubble.findMany({ where: isUnlimited ? {} : { isAvailable: true }, orderBy: [{ price: 'asc' }, { createdAt: 'desc' }] }),
      db.inventoryItem.findMany({ where: isUnlimited ? {} : { isAvailable: true }, orderBy: [{ price: 'asc' }, { createdAt: 'desc' }] }),
      db.userAvatarFrame.findMany({ where: { userId }, select: { frameId: true } }),
      db.userTitle.findMany({ where: { userId }, select: { titleId: true } }),
      db.userProfileBanner.findMany({ where: { userId }, select: { bannerId: true } }),
      db.userBannerEffect.findMany({ where: { userId }, select: { effectId: true } }),
      db.userChatBubble.findMany({ where: { userId }, select: { bubbleId: true } }),
      db.userInventory.findMany({ where: { userId }, select: { itemId: true } }),
      getCoinBalance(userId, db),
    ])
    return NextResponse.json({
      success: true,
      data: {
        frames: frames.map((item) => ({ ...item, owned: ownedFrames.some((owned) => owned.frameId === item.id) })),
        titles: titles.map((item) => ({ ...item, owned: ownedTitles.some((owned) => owned.titleId === item.id) })),
        banners: banners.map((item) => ({ ...item, owned: ownedBanners.some((owned) => owned.bannerId === item.id) })),
        bannerEffects: bannerEffects.map((item) => ({ ...item, owned: ownedBannerEffects.some((owned) => owned.effectId === item.id) })),
        chatBubbles: chatBubbles.map((item) => ({ ...item, owned: ownedChatBubbles.some((owned) => owned.bubbleId === item.id) })),
        items: items.map((item) => ({ ...item, owned: ownedItems.some((owned) => owned.itemId === item.id) })),
        balance,
        isUnlimited,
      },
    }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
  } catch (error) {
    console.error('SHOP_COSMETICS_GET:', error)
    return NextResponse.json({ success: false, message: 'Gagal memuat katalog Shop.' }, { status: 500 })
  }
  })
}

export async function POST(req: Request) {
  return withRuntimePrisma(async (db) => {
  try {
    const session = await getServerSession(createAuthOptions(db))
    if (!session?.user?.id) return NextResponse.json({ success: false, message: 'Silakan login.' }, { status: 401 })
    const userId = session.user.id
    if (!(await isActiveUser(userId, db))) return NextResponse.json({ success: false, message: 'Akun tidak dapat berbelanja.' }, { status: 403 })

    let body: unknown
    try {
      body = await req.json()
    } catch {
      return NextResponse.json({ success: false, message: 'Format permintaan tidak valid.' }, { status: 400 })
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ success: false, message: 'Produk tidak valid.' }, { status: 400 })
    }
    const input = body as Record<string, unknown>
    const kind = input.kind
    const id = typeof input.id === 'string' ? input.id.trim() : ''
    if (typeof kind !== 'string' || !['frame', 'title', 'banner', 'bannerEffect', 'chatBubble', 'item'].includes(kind) || !id || id.length > 191) {
      return NextResponse.json({ success: false, message: 'Produk tidak valid.' }, { status: 400 })
    }

    const isUnlimited = await hasUnlimitedCoins(userId, db)
    const result = await db.$transaction(async (tx) => {
      const account = await tx.user.findUnique({
        where: { id: userId },
        select: { isBanned: true, role: true, userRoles: { select: { role: true } } },
      })
      if (!account || account.isBanned) throw new Error('SHOP_ACCESS_REVOKED')
      const transactionUnlimited = account.role === 'FOUNDER' || account.userRoles.some((item) => item.role === 'FOUNDER')

      if (kind === 'item') {
        const product = await tx.inventoryItem.findFirst({ where: transactionUnlimited ? { id } : { id, isAvailable: true } })
        if (!product) throw new Error('PRODUCT_NOT_AVAILABLE')
        if (!Number.isSafeInteger(product.price) || product.price < 0) throw new Error('INVALID_PRODUCT_PRICE')
        const existing = await tx.userInventory.findFirst({ where: { userId, itemId: id }, select: { id: true } })
        if (existing) return { alreadyOwned: true, balance: (await tx.coinWallet.findUnique({ where: { userId } }))?.balance ?? 0, isUnlimited: transactionUnlimited }
        await tx.coinWallet.upsert({ where: { userId }, create: { userId, balance: 0 }, update: {} })
        if (!transactionUnlimited) {
          const charged = await tx.coinWallet.updateMany({ where: { userId, balance: { gte: product.price } }, data: { balance: { decrement: product.price } } })
          if (charged.count !== 1) throw new Error('INSUFFICIENT_COINS')
          await tx.user.update({ where: { id: userId }, data: { coins: { decrement: product.price } } })
        }
        const wallet = await tx.coinWallet.findUniqueOrThrow({ where: { userId }, select: { balance: true } })
        if (product.price > 0 && !transactionUnlimited) await tx.coinTransaction.create({ data: { userId, type: 'PURCHASE', amount: -product.price, balance: wallet.balance, referenceId: product.id, description: 'Shop Item: ' + product.name } })
        await tx.userInventory.create({ data: { userId, itemId: id } })
        return { alreadyOwned: false, balance: wallet.balance, productName: product.name, isUnlimited: transactionUnlimited }
      }

      if (kind === 'banner') {
        const product = await tx.profileBanner.findFirst({ where: transactionUnlimited ? { id } : { id, isAvailable: true } })
        if (!product) throw new Error('PRODUCT_NOT_AVAILABLE')
        if (!Number.isSafeInteger(product.price) || product.price < 0) throw new Error('INVALID_PRODUCT_PRICE')
        const existing = await tx.userProfileBanner.findUnique({ where: { userId_bannerId: { userId, bannerId: id } } })
        if (existing) return { alreadyOwned: true, balance: (await tx.coinWallet.findUnique({ where: { userId } }))?.balance ?? 0, isUnlimited: transactionUnlimited }
        await tx.coinWallet.upsert({ where: { userId }, create: { userId, balance: 0 }, update: {} })
        if (!transactionUnlimited) {
          const charged = await tx.coinWallet.updateMany({ where: { userId, balance: { gte: product.price } }, data: { balance: { decrement: product.price } } })
          if (charged.count !== 1) throw new Error('INSUFFICIENT_COINS')
          await tx.user.update({ where: { id: userId }, data: { coins: { decrement: product.price } } })
        }
        const wallet = await tx.coinWallet.findUniqueOrThrow({ where: { userId }, select: { balance: true } })
        if (product.price > 0 && !transactionUnlimited) await tx.coinTransaction.create({ data: { userId, type: 'PURCHASE', amount: -product.price, balance: wallet.balance, referenceId: product.id, description: 'Shop Profile Banner: ' + product.name } })
        await tx.userProfileBanner.create({ data: { userId, bannerId: id } })
        return { alreadyOwned: false, balance: wallet.balance, productName: product.name, isUnlimited: transactionUnlimited }
      }

      if (kind === 'bannerEffect') {
        const product = await tx.bannerEffect.findFirst({ where: transactionUnlimited ? { id } : { id, isAvailable: true } })
        if (!product) throw new Error('PRODUCT_NOT_AVAILABLE')
        if (!Number.isSafeInteger(product.price) || product.price < 0) throw new Error('INVALID_PRODUCT_PRICE')
        const existing = await tx.userBannerEffect.findUnique({ where: { userId_effectId: { userId, effectId: id } } })
        if (existing) return { alreadyOwned: true, balance: (await tx.coinWallet.findUnique({ where: { userId } }))?.balance ?? 0, isUnlimited: transactionUnlimited }
        await tx.coinWallet.upsert({ where: { userId }, create: { userId, balance: 0 }, update: {} })
        if (!transactionUnlimited) {
          const charged = await tx.coinWallet.updateMany({ where: { userId, balance: { gte: product.price } }, data: { balance: { decrement: product.price } } })
          if (charged.count !== 1) throw new Error('INSUFFICIENT_COINS')
          await tx.user.update({ where: { id: userId }, data: { coins: { decrement: product.price } } })
        }
        const wallet = await tx.coinWallet.findUniqueOrThrow({ where: { userId }, select: { balance: true } })
        if (product.price > 0 && !transactionUnlimited) await tx.coinTransaction.create({ data: { userId, type: 'PURCHASE', amount: -product.price, balance: wallet.balance, referenceId: product.id, description: 'Shop Banner Effect: ' + product.name } })
        await tx.userBannerEffect.create({ data: { userId, effectId: id } })
        return { alreadyOwned: false, balance: wallet.balance, productName: product.name, isUnlimited: transactionUnlimited }
      }

      if (kind === 'chatBubble') {
        const product = await tx.chatBubble.findFirst({ where: transactionUnlimited ? { id } : { id, isAvailable: true } })
        if (!product) throw new Error('PRODUCT_NOT_AVAILABLE')
        if (!Number.isSafeInteger(product.price) || product.price < 0) throw new Error('INVALID_PRODUCT_PRICE')
        const existing = await tx.userChatBubble.findUnique({ where: { userId_bubbleId: { userId, bubbleId: id } } })
        if (existing) return { alreadyOwned: true, balance: (await tx.coinWallet.findUnique({ where: { userId } }))?.balance ?? 0, isUnlimited: transactionUnlimited }
        await tx.coinWallet.upsert({ where: { userId }, create: { userId, balance: 0 }, update: {} })
        if (!transactionUnlimited) {
          const charged = await tx.coinWallet.updateMany({ where: { userId, balance: { gte: product.price } }, data: { balance: { decrement: product.price } } })
          if (charged.count !== 1) throw new Error('INSUFFICIENT_COINS')
          await tx.user.update({ where: { id: userId }, data: { coins: { decrement: product.price } } })
        }
        const wallet = await tx.coinWallet.findUniqueOrThrow({ where: { userId }, select: { balance: true } })
        if (product.price > 0 && !transactionUnlimited) await tx.coinTransaction.create({ data: { userId, type: 'PURCHASE', amount: -product.price, balance: wallet.balance, referenceId: product.id, description: 'Shop Chat Bubble: ' + product.name } })
        await tx.userChatBubble.create({ data: { userId, bubbleId: id } })
        return { alreadyOwned: false, balance: wallet.balance, productName: product.name, isUnlimited: transactionUnlimited }
      }

      if (kind === 'frame') {
        const product = await tx.avatarFrame.findFirst({ where: transactionUnlimited ? { id } : { id, isAvailable: true } })
        if (!product) throw new Error('PRODUCT_NOT_AVAILABLE')
        if (!Number.isSafeInteger(product.price) || product.price < 0) throw new Error('INVALID_PRODUCT_PRICE')
        const existing = await tx.userAvatarFrame.findUnique({ where: { userId_frameId: { userId, frameId: id } } })
        if (existing) return { alreadyOwned: true, balance: (await tx.coinWallet.findUnique({ where: { userId } }))?.balance ?? 0, isUnlimited: transactionUnlimited }
        await tx.coinWallet.upsert({ where: { userId }, create: { userId, balance: 0 }, update: {} })
        if (!transactionUnlimited) {
          const charged = await tx.coinWallet.updateMany({ where: { userId, balance: { gte: product.price } }, data: { balance: { decrement: product.price } } })
          if (charged.count !== 1) throw new Error('INSUFFICIENT_COINS')
          await tx.user.update({ where: { id: userId }, data: { coins: { decrement: product.price } } })
        }
        const wallet = await tx.coinWallet.findUniqueOrThrow({ where: { userId }, select: { balance: true } })
        if (product.price > 0 && !transactionUnlimited) {
          await tx.coinTransaction.create({ data: { userId, type: 'PURCHASE', amount: -product.price, balance: wallet.balance, referenceId: product.id, description: 'Shop Avatar Frame: ' + product.name } })
        }
        await tx.userAvatarFrame.create({ data: { userId, frameId: id } })
        return { alreadyOwned: false, balance: wallet.balance, productName: product.name, isUnlimited: transactionUnlimited }
      }

      const product = await tx.title.findFirst({ where: transactionUnlimited ? { id } : { id, isAvailable: true } })
      if (!product) throw new Error('PRODUCT_NOT_AVAILABLE')
        if (!Number.isSafeInteger(product.price) || product.price < 0) throw new Error('INVALID_PRODUCT_PRICE')
      const existing = await tx.userTitle.findUnique({ where: { userId_titleId: { userId, titleId: id } } })
      if (existing) return { alreadyOwned: true, balance: (await tx.coinWallet.findUnique({ where: { userId } }))?.balance ?? 0, isUnlimited: transactionUnlimited }
      await tx.coinWallet.upsert({ where: { userId }, create: { userId, balance: 0 }, update: {} })
      if (!transactionUnlimited) {
        const charged = await tx.coinWallet.updateMany({ where: { userId, balance: { gte: product.price } }, data: { balance: { decrement: product.price } } })
        if (charged.count !== 1) throw new Error('INSUFFICIENT_COINS')
        await tx.user.update({ where: { id: userId }, data: { coins: { decrement: product.price } } })
      }
      const wallet = await tx.coinWallet.findUniqueOrThrow({ where: { userId }, select: { balance: true } })
      if (product.price > 0 && !transactionUnlimited) {
        await tx.coinTransaction.create({ data: { userId, type: 'PURCHASE', amount: -product.price, balance: wallet.balance, referenceId: product.id, description: 'Shop Title: ' + product.name } })
      }
      await tx.userTitle.create({ data: { userId, titleId: id } })
      return { alreadyOwned: false, balance: wallet.balance, productName: product.name, isUnlimited: transactionUnlimited }
    }, { isolationLevel: 'Serializable' })

    return NextResponse.json({ success: true, data: result, message: result.alreadyOwned ? 'Item sudah ada di inventory.' : 'Pembelian berhasil. Item masuk ke inventory.' }, { headers: { 'Cache-Control': 'private, no-store, max-age=0' } })
  } catch (error) {
    if (error instanceof Error && error.message === 'SHOP_ACCESS_REVOKED') return NextResponse.json({ success: false, message: 'Akun atau akses Shop tidak lagi tersedia.' }, { status: 403 })
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2034') return NextResponse.json({ success: false, message: 'Data pembelian berubah. Muat ulang Shop lalu coba lagi.' }, { status: 409 })
    if (error instanceof Error && error.message === 'INSUFFICIENT_COINS') return NextResponse.json({ success: false, message: 'Coins tidak cukup.' }, { status: 409 })
    if (error instanceof Error && error.message === 'PRODUCT_NOT_AVAILABLE') return NextResponse.json({ success: false, message: 'Produk tidak tersedia.' }, { status: 404 })
    if (error instanceof Error && error.message === 'INVALID_PRODUCT_PRICE') return NextResponse.json({ success: false, message: 'Harga produk tidak valid. Hubungi admin.' }, { status: 409 })
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return NextResponse.json({ success: false, message: 'Produk sudah dimiliki.' }, { status: 409 })
    console.error('SHOP_COSMETICS_POST:', error)
    return NextResponse.json({ success: false, message: 'Pembelian gagal diproses.' }, { status: 500 })
  }
  })
}
