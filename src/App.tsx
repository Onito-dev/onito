'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import {
  Flame, Layers, Building2, Search, Filter, ShieldCheck, Sparkles,
  SlidersHorizontal, CheckCircle2, AlertCircle, HelpCircle, PackagePlus,
  Compass, CreditCard, ClipboardList, ShoppingBag, Dices, User as UserIcon
} from 'lucide-react';
import { BoardGame, KickstarterCampaign, Vendor, Order, CartItem, User, GameEdition, CartSleeveSelection, CampaignTier, CardSleeve, SelectedAddon, InstallmentPlanConfig } from './types';
import { useAuth } from './context/AuthContext';
import { generateCampaignJsonLd, generateGameJsonLd, formatToman, formatNumberFa, calculateInstallmentBreakdown } from './lib/utils';
import { Navbar } from './components/Navbar';
import { KickstarterHero } from './components/KickstarterHero';
import { KickstarterCard } from './components/KickstarterCard';
import { GameCard } from './components/GameCard';
import { CampaignDetailView } from './components/CampaignDetailView';
import { GameDetailView } from './components/GameDetailView';
import { VendorDetailView } from './components/VendorDetailView';
import { SleeveCalculatorModal } from './components/SleeveCalculatorModal';
import { CartDrawer } from './components/CartDrawer';
import { CheckoutView } from './components/CheckoutView';
import { OrdersTrackerView } from './components/OrdersTrackerView';
import { VendorAdminDashboard } from './components/VendorAdminDashboard';
import { UserProfileDashboard } from './components/UserProfileDashboard';
import { AuthForm } from './components/AuthForm';
import { HomeGraphicGrid } from './components/HomeGraphicGrid';
import { MusicAtmosphereView } from './components/MusicAtmosphereView';
import { MobileBottomNav } from './components/MobileBottomNav';
import { ShopView } from './components/ShopView';
import { Footer } from './components/Footer';

export type StorefrontView = 'home'|'kickstarter'|'games'|'shop'|'vendors'|'orders'|'admin'|'profile'|'music'|'checkout';
export interface StorefrontRoute { view: StorefrontView; campaignSlug?: string; gameSlug?: string; vendorSlug?: string; }
interface AppProps { route?: StorefrontRoute; }
const CART_STORAGE_KEY = 'onito-storefront-cart-v1';

type CatalogResponse<T> = { success?: boolean; data?: T[] };

export default function App({ route = { view: 'home' } }: AppProps) {
  const router = useRouter();
  const { user: authUser, tokens, isAuthenticated, logout } = useAuth();
  const [campaigns, setCampaigns] = useState<KickstarterCampaign[]>([]);
  const [games, setGames] = useState<BoardGame[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const defaultGuest: User = { id:'guest', phone:'', displayName:'مهمان', username:'guest', role:'user', addresses:[], createdAt:new Date().toISOString() };
  const [displayUser, setDisplayUser] = useState<User>(defaultGuest);
  useEffect(() => { setDisplayUser(authUser || defaultGuest); }, [authUser]);
  const currentUser = displayUser;
  const [cart, setCart] = useState<CartItem[]>([]);
  const [hasRestoredCart, setHasRestoredCart] = useState(false);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [discountAmount, setDiscountAmount] = useState(0);
  const [couponCode, setCouponCode] = useState('');
  const [sleeveAdvisorGame, setSleeveAdvisorGame] = useState<BoardGame|null>(null);
  const [toastMessage, setToastMessage] = useState<{text:string;type:'success'|'info'|'error'}|null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('همه');
  const [selectedMechanism, setSelectedMechanism] = useState('همه');
  const [campaignFilter, setCampaignFilter] = useState<'all'|'active'|'ending'|'funded'>('all');
  const [sortBy, setSortBy] = useState<'bgg'|'priceAsc'|'priceDesc'|'newest'>('bgg');

  useEffect(() => { try { const raw = localStorage.getItem(CART_STORAGE_KEY); if (raw) setCart(JSON.parse(raw)); } catch { localStorage.removeItem(CART_STORAGE_KEY); } finally { setHasRestoredCart(true); } }, []);
  useEffect(() => { if (hasRestoredCart) localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart)); }, [cart, hasRestoredCart]);
  useEffect(() => {
    const load = async () => {
      const results = await Promise.allSettled([
        fetch('/api/campaigns').then(r=>r.json() as Promise<CatalogResponse<KickstarterCampaign>>),
        fetch('/api/games').then(r=>r.json() as Promise<CatalogResponse<BoardGame>>),
        fetch('/api/vendors').then(r=>r.json() as Promise<CatalogResponse<Vendor>>),
        fetch('/api/orders', { headers: tokens?.accessToken ? { Authorization:`Bearer ${tokens.accessToken}` } : {} }).then(r=>r.json() as Promise<CatalogResponse<Order>>),
      ]);
      const [c,g,v,o] = results;
      if (c.status==='fulfilled' && c.value.success) setCampaigns(c.value.data || []);
      if (g.status==='fulfilled' && g.value.success) setGames(g.value.data || []);
      if (v.status==='fulfilled' && v.value.success) setVendors(v.value.data || []);
      if (o.status==='fulfilled' && o.value.success) setOrders(o.value.data || []);
    };
    void load();
  }, [tokens]);
  const showToast = (text:string, type:'success'|'info'|'error'='success') => { setToastMessage({text,type}); window.setTimeout(()=>setToastMessage(null),3500); };
  const routeView = route.view;
  const activeTab = (routeView==='checkout'?'shop':routeView==='shop'?'games':routeView) as Exclude<StorefrontView,'checkout'|'shop'>;
  const selectedCampaignId = useMemo(()=>route.campaignSlug ? campaigns.find(c=>c.slug===route.campaignSlug||c.id===route.campaignSlug)?.id || null : null,[campaigns,route.campaignSlug]);
  const selectedGameId = useMemo(()=>route.gameSlug ? games.find(g=>g.slug===route.gameSlug||g.id===route.gameSlug)?.id || null : null,[games,route.gameSlug]);
  const selectedVendorId = useMemo(()=>route.vendorSlug ? vendors.find(v=>v.slug===route.vendorSlug||v.id===route.vendorSlug)?.id || null : null,[vendors,route.vendorSlug]);
  const heroCampaign = campaigns[0];
  const categories = useMemo(()=>['همه',...new Set(games.flatMap(g=>g.categories))],[games]);
  const mechanisms = useMemo(()=>['همه',...new Set(games.flatMap(g=>g.mechanisms))],[games]);
  const filteredGames = useMemo(()=>games.filter(g=>g.inStock && (!searchQuery || g.titleFa.toLowerCase().includes(searchQuery.toLowerCase()) || g.titleEn.toLowerCase().includes(searchQuery.toLowerCase())) && (selectedCategory==='همه'||g.categories.includes(selectedCategory)) && (selectedMechanism==='همه'||g.mechanisms.includes(selectedMechanism))).sort((a,b)=>sortBy==='priceAsc'?a.priceToman-b.priceToman:sortBy==='priceDesc'?b.priceToman-a.priceToman:sortBy==='newest'?b.yearPublished-a.yearPublished:(a.bggRank||9999)-(b.bggRank||9999)),[games,searchQuery,selectedCategory,selectedMechanism,sortBy]);
  const filteredCampaigns = useMemo(()=>campaigns.filter(c=>campaignFilter==='active'?c.status==='active':campaignFilter==='funded'?c.raisedToman>=c.goalToman:campaignFilter==='ending'?c.daysRemaining<=10:true),[campaigns,campaignFilter]);
  const handleNavClick = (tab: 'kickstarter'|'games'|'vendors'|'orders'|'admin'|'profile'|'shop'|'home'|'music') => router.push(({home:'/',kickstarter:'/kickstarter',games:'/shop',shop:'/shop',vendors:'/vendors',orders:'/orders',admin:'/admin',profile:'/profile',music:'/music'} as const)[tab]);
  const handleSelectCampaign = (id:string) => { const c=campaigns.find(x=>x.id===id); router.push(`/kickstarter/${c?.slug||id}`); };
  const handleSelectGame = (id:string) => { const g=games.find(x=>x.id===id); router.push(`/shop/${g?.slug||id}`); };
  const handleSelectVendor = (id:string) => { const v=vendors.find(x=>x.id===id); router.push(`/vendors/${v?.slug||id}`); };
  const handleAddGameToCart = (game:BoardGame, edition?:GameEdition, sleeves:CartSleeveSelection[]=[] ) => { const e=edition||game.editions[0]; const item:CartItem={id:`cart_${Date.now()}`,gameId:game.id,gameTitleFa:game.titleFa,gameTitleEn:game.titleEn,coverImage:game.images.cover,vendorId:game.vendorId,vendorName:game.vendor?.nameFa||'',isKickstarter:false,editionId:e?.id,editionName:e?.name,unitPriceToman:game.priceToman+(e?.priceModifierToman||0),quantity:1,selectedSleeves:sleeves}; setCart(prev=>[...prev,item]); setIsCartOpen(true); showToast(`بازی «${game.titleFa}» به سبد خرید اضافه شد!`); };
  const handlePledgeCampaign = (campaign:KickstarterCampaign,tier:CampaignTier,includeSleeves=false) => { const game=campaign.game; const item:CartItem={id:`pledge_${Date.now()}`,gameId:game?.id||campaign.gameId,gameTitleFa:campaign.titleFa,gameTitleEn:campaign.titleEn,coverImage:tier.thumbnail||campaign.heroBanner,vendorId:campaign.vendorId,vendorName:campaign.vendor?.nameFa||'',isKickstarter:true,campaignId:campaign.id,tierId:tier.id,tierTitle:tier.titleFa,unitPriceToman:tier.priceToman,quantity:1,selectedSleeves:[],installmentPlan:game?.installmentPlans?.[0]}; setCart(prev=>[...prev,item]); setIsCartOpen(true); showToast('سطح حمایت به سبد خرید اضافه شد!'); };
  const handleOrderSuccess = (order:Order) => { setOrders(prev=>[order,...prev]); router.push('/orders'); };
  const handlePreorderProduct = (game:BoardGame) => handleAddGameToCart(game);
  const handleUploadReceiptForOrder = async (orderId:string, data:{receiptImageUrl:string;installmentNumber?:number}) => { if(tokens?.accessToken) { const order=orders.find(o=>o.id===orderId); const inst=order?.installmentSchedule?.find(i=>i.installmentNumber===data.installmentNumber); const url=inst?`/api/installments/${inst.id}/pay`:`/api/orders/${orderId}/upload-receipt`; await fetch(url,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${tokens.accessToken}`},body:JSON.stringify({receiptImageUrl:data.receiptImageUrl})}); } };
  const handlePayInstallment = () => showToast('رسید قسط برای بررسی ارسال شد.');
  const handleApproveReceipt = async (id:string) => { if(tokens?.accessToken) await fetch(`/api/orders/${id}/verify-receipt`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${tokens.accessToken}`},body:JSON.stringify({action:'approve'})}); };
  const handleRejectReceipt = async (id:string,reason:string) => { if(tokens?.accessToken) await fetch(`/api/orders/${id}/verify-receipt`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${tokens.accessToken}`},body:JSON.stringify({action:'reject',reason})}); };
  useEffect(()=>{ const obj=selectedCampaignId?campaigns.find(c=>c.id===selectedCampaignId):selectedGameId?games.find(g=>g.id===selectedGameId):null; if(!obj)return; const script=document.createElement('script'); script.type='application/ld+json'; script.id='onito-json-ld'; script.text=JSON.stringify(selectedCampaignId?generateCampaignJsonLd(obj as KickstarterCampaign):generateGameJsonLd(obj as BoardGame)); document.head.appendChild(script); return()=>document.getElementById('onito-json-ld')?.remove(); },[selectedCampaignId,selectedGameId,campaigns,games]);
  return <div className="w-full min-h-screen bg-[var(--cs-canvas)] text-gray-100 flex flex-col"><Navbar cartCount={cart.reduce((s,i)=>s+i.quantity,0)} openCart={()=>setIsCartOpen(true)} onOpenCart={()=>setIsCartOpen(true)} activeTab={activeTab==='games'?'shop':activeTab} onNavigate={handleNavClick} user={currentUser} searchQuery={searchQuery} setSearchQuery={setSearchQuery} onSelectGame={handleSelectGame} onSelectCampaign={handleSelectCampaign}/><main className="flex-1 pb-20 lg:pb-0">{routeView==='checkout'?<CheckoutView items={cart} user={currentUser} onBack={()=>router.push('/shop')} discountAmount={discountAmount} couponCode={couponCode} onOrderSuccess={handleOrderSuccess}/>:selectedCampaignId&&campaigns.length?<CampaignDetailView campaign={campaigns.find(c=>c.id===selectedCampaignId)||campaigns[0]} onBack={()=>router.push('/kickstarter')} onPreorder={(c, addons, plan, quantity)=>handlePledgeCampaign(c, c.tiers?.[0] || { id:'base', titleFa:c.titleFa, titleEn:c.titleEn, priceToman:c.basePriceToman, descriptionFa:'', includes:[], estimatedDelivery:'', backersCount:0 }, false)} onPledgeTier={handlePledgeCampaign} onSelectPledgeTier={handlePledgeCampaign} onOpenSleeveAdvisor={setSleeveAdvisorGame} onViewVendor={handleSelectVendor} onViewGame={handleSelectGame}/>:selectedGameId&&games.length?<GameDetailView game={games.find(g=>g.id===selectedGameId)||games[0]} onBack={()=>router.push('/shop')} onAddToCart={handleAddGameToCart} onOpenSleeveAdvisor={setSleeveAdvisorGame} onViewVendor={handleSelectVendor} onViewCampaign={handleSelectCampaign}/>:selectedVendorId&&vendors.length?<VendorDetailView vendor={vendors.find(v=>v.id===selectedVendorId)||vendors[0]} games={games.filter(g=>g.vendorId===selectedVendorId)} campaigns={campaigns.filter(c=>c.vendorId===selectedVendorId)} onBack={()=>router.push('/vendors')} onSelectGame={handleSelectGame} onSelectCampaign={handleSelectCampaign} onOpenSleeveAdvisor={setSleeveAdvisorGame} onAddToCart={handleAddGameToCart}/>:activeTab==='profile'?isAuthenticated?<UserProfileDashboard user={currentUser} orders={orders} onUpdateUser={setDisplayUser}/>:<AuthForm onSuccess={()=>router.refresh()}/>:activeTab==='orders'?<OrdersTrackerView orders={orders} onUploadReceiptForOrder={handleUploadReceiptForOrder} onPayInstallment={handlePayInstallment}/>:activeTab==='admin'?<VendorAdminDashboard orders={orders} campaigns={campaigns} vendors={vendors} user={currentUser} onApproveReceipt={handleApproveReceipt} onRejectReceipt={handleRejectReceipt}/>:activeTab==='vendors'&&vendors.length?<VendorDetailView vendor={vendors[0]} games={games} campaigns={campaigns} onBack={()=>router.push('/')} onSelectGame={handleSelectGame} onSelectCampaign={handleSelectCampaign} onOpenSleeveAdvisor={setSleeveAdvisorGame} onAddToCart={handleAddGameToCart}/>:activeTab==='music'?<MusicAtmosphereView/>:activeTab==='games'?<ShopView games={games} filteredGames={filteredGames} categories={categories} mechanisms={mechanisms} selectedCategory={selectedCategory} setSelectedCategory={setSelectedCategory} selectedMechanism={selectedMechanism} setSelectedMechanism={setSelectedMechanism} sortBy={sortBy} setSortBy={setSortBy} searchQuery={searchQuery} onSelectGame={handleSelectGame} onOpenSleeveAdvisor={setSleeveAdvisorGame} onAddToCart={handleAddGameToCart}/>:activeTab==='kickstarter'&&heroCampaign?<div className="max-w-7xl mx-auto p-6"><KickstarterHero campaign={heroCampaign} onViewCampaign={handleSelectCampaign} onQuickPledge={c=>handlePledgeCampaign(c,c.tiers[0])}/><div className="grid md:grid-cols-2 gap-8 mt-8">{filteredCampaigns.map(c=><KickstarterCard key={c.id} campaign={c} onSelect={handleSelectCampaign}/>)}</div></div>:<div className="max-w-7xl mx-auto p-6"><HomeGraphicGrid onNavigate={handleNavClick} onOpenSleeveAdvisor={setSleeveAdvisorGame} games={games} campaigns={campaigns}/>{heroCampaign&&<KickstarterHero campaign={heroCampaign} onViewCampaign={handleSelectCampaign} onQuickPledge={c=>handlePledgeCampaign(c,c.tiers[0])}/>}<div className="grid grid-cols-2 lg:grid-cols-4 gap-6 mt-8">{filteredGames.map(g=><GameCard key={g.id} game={g} onSelect={handleSelectGame} onOpenSleeveAdvisor={setSleeveAdvisorGame} onAddToCart={handleAddGameToCart}/>)}</div></div>}</main>{isCartOpen&&<CartDrawer isOpen={isCartOpen} onClose={()=>setIsCartOpen(false)} items={cart} onUpdateQuantity={(id,d)=>setCart(p=>p.map(i=>i.id===id?{...i,quantity:Math.max(1,i.quantity+d)}:i))} onRemoveItem={id=>setCart(p=>p.filter(i=>i.id!==id))} onProceedToCheckout={()=>router.push('/checkout')} couponCode={couponCode} setCouponCode={setCouponCode} discountAmount={discountAmount} onApplyCoupon={(code,amount)=>{setCouponCode(code);setDiscountAmount(amount)}}/>}<Footer onNavigate={handleNavClick} onSelectCampaign={handleSelectCampaign}/><MobileBottomNav activeTab={activeTab} onNavigate={handleNavClick} user={currentUser}/></div>;
}
