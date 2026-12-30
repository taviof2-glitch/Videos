import SobrantesAviso from './ui/SobrantesAviso'
import FotoOrigen from './ui/FotoOrigen'
import { useLiveQuery } from 'dexie-react-hooks'
import { Suspense, useEffect, type ReactNode } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { getCurrentBusiness } from './data/business'
import { migrateDocs } from './data/docs'
import { seedDefaultExpenseCategories } from './data/categories'
import { relinkLocalJobs } from './data/jobs'
import { can, currentActor, type Permission } from './data/team'
import { ActorContext, useActor } from './ui/actor'
import Layout from './ui/Layout'
import { ErrorBoundary, lazyPage as lazy } from './ui/lazyPage'
const ContactForm = lazy(() => import('./pages/ContactForm'))
const BusinessProfile = lazy(() => import('./pages/BusinessProfile'))
const Contacts = lazy(() => import('./pages/Contacts'))
const ShareIn = lazy(() => import('./pages/ShareIn'))
import Home from './pages/Home'
const DebtDetail = lazy(() => import('./pages/DebtDetail'))
const Debts = lazy(() => import('./pages/Debts'))
const ExpenseForm = lazy(() => import('./pages/ExpenseForm'))
const Inventory = lazy(() => import('./pages/Inventory'))
const MovementDetail = lazy(() => import('./pages/MovementDetail'))
const Movements = lazy(() => import('./pages/Movements'))
const More = lazy(() => import('./pages/More'))
const QuoteDetail = lazy(() => import('./pages/QuoteDetail'))
const QuoteForm = lazy(() => import('./pages/QuoteForm'))
const Quotes = lazy(() => import('./pages/Quotes'))
const PurchaseDetail = lazy(() => import('./pages/PurchaseDetail'))
const PurchaseForm = lazy(() => import('./pages/PurchaseForm'))
const FixedPayments = lazy(() => import('./pages/FixedPayments'))
const Jobs = lazy(() => import('./pages/Jobs'))
const Agenda = lazy(() => import('./pages/Agenda'))
const Campaigns = lazy(() => import('./pages/Campaigns'))
const Search = lazy(() => import('./pages/Search'))
const WeekPlan = lazy(() => import('./pages/WeekPlan'))
const WorkMode = lazy(() => import('./pages/WorkMode'))
const Shop = lazy(() => import('./pages/Shop'))
const Tools = lazy(() => import('./pages/Tools'))
const Present = lazy(() => import('./pages/Present'))
const House = lazy(() => import('./pages/House'))
const Designer = lazy(() => import('./pages/Designer'))
const KitchenDesigner = lazy(() => import('./pages/KitchenDesigner'))
const CutPlanner = lazy(() => import('./pages/CutPlanner'))
const RoomPlanner = lazy(() => import('./pages/RoomPlanner'))
const HousePlanner = lazy(() => import('./pages/HousePlanner'))
const MyMoney = lazy(() => import('./pages/MyMoney'))
const MaterialNeeds = lazy(() => import('./pages/MaterialNeeds'))
const Notes = lazy(() => import('./pages/Notes'))
const NoteEdit = lazy(() => import('./pages/NoteEdit'))
const Gallery = lazy(() => import('./pages/Gallery'))
const Trash = lazy(() => import('./pages/Trash'))
const CashCut = lazy(() => import('./pages/CashCut'))
const BotTest = lazy(() => import('./pages/BotTest'))
const Assistant = lazy(() => import('./pages/Assistant'))
const MyCalendar = lazy(() => import('./pages/MyCalendar'))
const Materials = lazy(() => import('./pages/Materials'))
const Purchases = lazy(() => import('./pages/Purchases'))
const Stats = lazy(() => import('./pages/Stats'))
const Catalog = lazy(() => import('./pages/Catalog'))
const OrderDetail = lazy(() => import('./pages/OrderDetail'))
const OrderForm = lazy(() => import('./pages/OrderForm'))
const OrderPaste = lazy(() => import('./pages/OrderPaste'))
const Orders = lazy(() => import('./pages/Orders'))
const Sales = lazy(() => import('./pages/Sales'))
const Attendance = lazy(() => import('./pages/Attendance'))
const PaymentForm = lazy(() => import('./pages/PaymentForm'))
const Receipt = lazy(() => import('./pages/Receipt'))
const SaleForm = lazy(() => import('./pages/SaleForm'))
const ProductForm = lazy(() => import('./pages/ProductForm'))
import Welcome from './pages/Welcome'
const Account = lazy(() => import('./pages/Account'))
const Businesses = lazy(() => import('./pages/Businesses'))
const Quoter = lazy(() => import('./pages/Quoter'))
const Team = lazy(() => import('./pages/Team'))
import UserGate from './pages/UserGate'

/** Deja pasar solo a quien tiene el permiso (o al dueño). Es una restricción de la pantalla, no de los datos: ver pages/Team.tsx. */
function Need({ perm, children }: { perm: Permission | 'owner'; children: ReactNode }) {
  const actor = useActor()
  const ok = perm === 'owner' ? actor.role === 'owner' : can(actor, perm)
  return ok ? <>{children}</> : <Navigate to="/" replace />
}

export default function App() {
  const { pathname } = useLocation()
  // undefined = cargando, null = no hay negocio todavía
  const business = useLiveQuery(async () => (await getCurrentBusiness()) ?? null, [])

  const actor = useLiveQuery(async () => (business ? await currentActor(business.id) : undefined), [business?.id])
  // Negocios que ya existían antes de que hubiera categorías de gasto de fábrica.
  const businessId = business?.id
  useEffect(() => {
    if (businessId) void seedDefaultExpenseCategories(businessId)
  }, [businessId])
  // Obras guardadas en la venta de una cotización (como se hacía antes) pasan a la cotización, donde está su despiece.
  // Con cuenta conectada lo hace la sincronización, después de bajar lo último (ver sync/runner.ts).
  useEffect(() => {
    if (businessId) void relinkLocalJobs(businessId)
  }, [businessId])
  // Planos, diseños, casas y despieces que aún vivían dentro del negocio pasan a su propia fila (no se pisan entre teléfonos).
  const legacyDocs = !!(business && (business.rooms || business.designs || business.housePlans || business.cutProjects))
  useEffect(() => {
    if (businessId && legacyDocs) void migrateDocs(businessId)
  }, [businessId, legacyDocs])

  if (business === undefined) return <p className="loading">Cargando…</p>

  if (business === null) {
    return (
      <ErrorBoundary path={pathname}><Suspense fallback={<p className="loading">Cargando…</p>}><Routes>
        <Route path="/bienvenida" element={<Welcome />} />
        <Route path="/cuenta" element={<main className="welcome"><Account business={null} /></main>} />
        <Route path="*" element={<Navigate to="/bienvenida" replace />} />
      </Routes></Suspense></ErrorBoundary>
    )
  }

  if (actor === undefined) return <p className="loading">Cargando…</p>
  if (actor === null) return <UserGate business={business} />

  // Cotizador y Asistente no se desmontan al cambiar de pestaña: al regresar siguen como los dejaste.
  // Solo entra aquí lo que el usuario puede ver: un rebote montado y escondido lo regresaría a Inicio en cada cambio de pantalla.
  const aiOk = can(actor, 'balance')
  const keep = {
    '/cotizador': <Quoter business={business} />,
    ...(aiOk && { '/asistente': <Assistant business={business} /> }),
  }
  return (
    <ActorContext.Provider value={actor}>
    <ErrorBoundary path={pathname}><Suspense fallback={<p className="loading">Cargando…</p>}><Routes>
      <Route element={<Layout businessName={business.name} businessId={business.id} logo={business.logo} keep={keep} />}>
        <Route index element={<Home business={business} />} />
        <Route path="balance" element={<Need perm="balance"><Movements business={business} /></Need>} />
        <Route path="cuenta" element={<Need perm="owner"><Account business={business} /></Need>} />
        <Route path="venta/nueva" element={<SaleForm business={business} />} />
        <Route path="venta/:id" element={<MovementDetail business={business} type="sale" />} />
        <Route path="venta/:id/editar" element={<Need perm="void"><SaleForm business={business} /></Need>} />
        <Route path="venta/:id/comprobante" element={<Receipt business={business} />} />
        <Route path="gasto/nuevo" element={<Need perm="expenses"><ExpenseForm business={business} /></Need>} />
        <Route path="gasto/:id" element={<Need perm="expenses"><MovementDetail business={business} type="expense" /></Need>} />
        <Route path="gasto/:id/editar" element={<Need perm="void"><ExpenseForm business={business} /></Need>} />
        <Route path="deudas" element={<Debts business={business} />} />
        <Route path="deudas/:contactId" element={<DebtDetail business={business} />} />
        <Route path="deudas/:contactId/abono" element={<PaymentForm business={business} />} />
        <Route path="inventario" element={<Inventory business={business} />} />
        <Route path="inventario/nuevo" element={<Need perm="inventory"><ProductForm business={business} /></Need>} />
        <Route path="inventario/:id" element={<Need perm="inventory"><ProductForm business={business} /></Need>} />
        <Route path="clientes" element={<Contacts business={business} type="customer" />} />
        <Route path="clientes/nuevo" element={<ContactForm business={business} type="customer" />} />
        <Route path="clientes/:id" element={<ContactForm business={business} type="customer" />} />
        <Route path="proveedores" element={<Need perm="expenses"><Contacts business={business} type="supplier" /></Need>} />
        <Route path="proveedores/nuevo" element={<Need perm="expenses"><ContactForm business={business} type="supplier" /></Need>} />
        <Route path="proveedores/:id" element={<Need perm="expenses"><ContactForm business={business} type="supplier" /></Need>} />
        <Route path="cotizaciones" element={<Quotes business={business} />} />
        <Route path="cotizaciones/nueva" element={<QuoteForm business={business} />} />
        <Route path="cotizaciones/:id" element={<QuoteDetail business={business} />} />
        <Route path="cotizaciones/:id/editar" element={<QuoteForm business={business} />} />
        <Route path="negocio" element={<Need perm="owner"><BusinessProfile business={business} /></Need>} />
        <Route path="negocios" element={<Need perm="owner"><Businesses business={business} /></Need>} />
        <Route path="cotizador" element={null} />
        <Route path="material" element={<Need perm="inventory"><Materials business={business} /></Need>} />
        <Route path="obras" element={<Jobs business={business} />} />
        <Route path="agenda" element={<Agenda business={business} />} />
        <Route path="mi-calendario" element={<Need perm="owner"><MyCalendar business={business} /></Need>} />
        <Route path="bot" element={aiOk ? <Need perm="owner"><BotTest business={business} /></Need> : <Navigate to="/" replace />} />
        <Route path="campanas" element={<Campaigns business={business} />} />
        <Route path="buscar" element={<Search business={business} />} />
        <Route path="taller/:id" element={<Shop business={business} />} />
        <Route path="presentar/:id" element={<Present business={business} />} />
        <Route path="cortes" element={<CutPlanner business={business} />} />
        <Route path="cocina-3d" element={<KitchenDesigner business={business} />} />
        <Route path="plano" element={<RoomPlanner business={business} />} />
        <Route path="mi-dinero" element={<Need perm="owner"><MyMoney business={business} /></Need>} />
        <Route path="plano-casa" element={<HousePlanner business={business} />} />
        <Route path="disenar" element={<Designer business={business} />} />
        <Route path="casa" element={<House business={business} />} />
        <Route path="herramientas" element={<Tools business={business} />} />
        <Route path="herramientas/:tab" element={<Tools business={business} />} />
        <Route path="modo-taller" element={<WorkMode business={business} />} />
        <Route path="plan" element={<WeekPlan business={business} />} />
        <Route path="material-necesario" element={<MaterialNeeds business={business} />} />
        <Route path="notas" element={<Notes business={business} />} />
        <Route path="notas/:id" element={<NoteEdit business={business} />} />
        <Route path="galeria" element={<Gallery business={business} />} />
        <Route path="papelera" element={<Need perm="owner"><Trash business={business} /></Need>} />
        <Route path="corte" element={<Need perm="balance"><CashCut business={business} /></Need>} />
        <Route path="asistente" element={aiOk ? null : <Navigate to="/" replace />} />
        <Route path="pagos" element={<Need perm="expenses"><FixedPayments business={business} /></Need>} />
        <Route path="compras" element={<Need perm="expenses"><Purchases business={business} /></Need>} />
        <Route path="compras/nueva" element={<Need perm="expenses"><PurchaseForm business={business} /></Need>} />
        <Route path="compras/:id" element={<Need perm="expenses"><PurchaseDetail business={business} /></Need>} />
        <Route path="estadisticas" element={<Need perm="balance"><Stats business={business} /></Need>} />
        <Route path="catalogo" element={<Need perm="owner"><Catalog business={business} /></Need>} />
        <Route path="ventas" element={<Need perm="balance"><Sales business={business} /></Need>} />
        <Route path="pedidos" element={<Orders business={business} />} />
        <Route path="pedidos/nuevo" element={<OrderForm business={business} />} />
        <Route path="compartir" element={<ShareIn />} />
        <Route path="pedidos/pegar" element={<OrderPaste business={business} />} />
        <Route path="pedidos/:id" element={<OrderDetail business={business} />} />
        <Route path="pedidos/:id/editar" element={<OrderForm business={business} />} />
        <Route path="horas" element={<Need perm="owner"><Attendance business={business} /></Need>} />
        <Route path="empleados" element={<Need perm="owner"><Team business={business} /></Need>} />
        <Route path="mas" element={<More business={business} />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes></Suspense></ErrorBoundary>
    <SobrantesAviso />
    <FotoOrigen />
    </ActorContext.Provider>
  )
}
