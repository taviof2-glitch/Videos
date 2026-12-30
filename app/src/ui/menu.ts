// El menú de «Más»: la única lista de pantallas por grupo. De aquí salen el menú (pages/More) y la migaja
// «Más · grupo» de arriba (ui/where), para que una pantalla nueva no quede sin su regreso.
import { Bot, Box, CookingPot, Scissors, Home as HomeIcon, Wrench, Boxes, CalendarCheck, CalendarClock, ChartLine, Hammer, FileText, Inbox, Package, ShoppingBag, ShoppingCart, Store, Tag, Truck, Users, Zap, CalendarDays, Images, Wallet, Megaphone, CalendarRange, PackageSearch, LayoutDashboard, PiggyBank, HardHat, NotebookPen, UserCog, Trash2, ReceiptText, Clock, type LucideIcon } from 'lucide-react'

export type MenuNeed = 'owner' | 'ai' | 'expenses' | 'inventory' | 'balance'
export type MenuItem = { to: string; label: string; hint?: string; icon: LucideIcon; need?: MenuNeed; /** Otras palabras con las que se busca. */ keywords?: string }

/** El menú en grupos, con nombres que no se confunden entre sí. */
export const MENU: { title: string; color: string; items: MenuItem[] }[] = [
  { title: 'Clientes y ventas', color: 'c-blue', items: [
    { to: '/clientes', label: 'Clientes', icon: Users, keywords: 'contactos teléfonos directorio' },
    { to: '/cotizaciones', label: 'Cotizaciones', icon: FileText, keywords: 'presupuestos folios' },
    { to: '/ventas', label: 'Ventas', hint: 'todas las anotadas', icon: ReceiptText, need: 'balance', keywords: 'notas recibos ingresos' },
    { to: '/pedidos', label: 'Pedidos', hint: 'del catálogo', icon: Inbox, keywords: 'órdenes encargos' },
    { to: '/bot', label: 'Bot de WhatsApp', hint: 'pruébalo como cliente', icon: Bot, need: 'owner', keywords: 'robot contestar automático cotizar solo mensajes prueba' },
    { to: '/campanas', label: 'Campañas', hint: 'mensajes de temporada', icon: Megaphone, keywords: 'promociones whatsapp avisos' },
    { to: '/galeria', label: 'Galería', hint: 'trabajos terminados', icon: Images, keywords: 'fotos portafolio' },
    { to: '/catalogo', label: 'Catálogo en línea', icon: ShoppingBag, need: 'owner', keywords: 'tienda página productos' },
  ] },
  { title: 'Cotizar y diseñar', color: 'c-orange', items: [
    { to: '/cotizador', label: 'Cotizador', hint: 'un mueble', icon: Zap, keywords: 'precio presupuesto mueble bases clóset cocina' },
    { to: '/casa', label: 'Cotizar una casa', hint: 'toda la visita', icon: HomeIcon, keywords: 'cuartos obra completa' },
    { to: '/plano', label: 'Plano del cuarto', icon: LayoutDashboard, keywords: 'medidas croquis' },
    { to: '/disenar', label: 'Diseñar mueble 3D', icon: Box, keywords: 'dibujar' },
    { to: '/cocina-3d', label: 'Cocina en 3D', icon: CookingPot, keywords: 'gabinetes' },
    { to: '/cortes', label: 'Despiece', hint: 'desde cero o de una obra', icon: Scissors, keywords: 'lista de cortes despieces piezas optimizar hojas tableros proveedor' },
  ] },
  { title: 'Obras y taller', color: 'c-indigo', items: [
    { to: '/notas', label: 'Notas', hint: 'medidas y apuntes', icon: NotebookPen, keywords: 'voy a medir medidas blog bloc apuntar visita puerta ancho alto muro hoja' },
    { to: '/obras', label: 'Obras', icon: Hammer, keywords: 'trabajos proyectos entregas' },
    { to: '/agenda', label: 'Agenda', icon: CalendarDays, keywords: 'citas visitas instalación calendario' },
    { to: '/mi-calendario', label: 'Mi calendario', hint: 'citas con aviso en tu teléfono', icon: CalendarCheck, need: 'owner', keywords: 'alarma google iphone android recordatorio conectar' },
    { to: '/modo-taller', label: 'Modo taller', hint: 'pantalla grande', icon: HardHat, keywords: 'despiece armado' },
    { to: '/plan', label: 'Plan de la semana', icon: CalendarRange, keywords: 'calendario horas trabajo' },
    { to: '/herramientas', label: 'Herramientas', hint: 'calculadoras y nivel', icon: Wrench, keywords: 'convertir pulgadas medidas máquinas' },
  ] },
  { title: 'Material y compras', color: 'c-brown', items: [
    { to: '/material', label: 'Material del taller', hint: 'hojas y herrajes', icon: Boxes, need: 'inventory', keywords: 'melamina tablero retacera retazos stock bodega' },
    { to: '/material-necesario', label: 'Qué comprar', hint: 'tu lista y las obras', icon: PackageSearch, keywords: 'mi lista apuntar por comprar pedido compras faltante ferretería' },
    { to: '/compras', label: 'Compras', icon: ShoppingCart, need: 'expenses', keywords: 'tickets facturas gastos' },
    { to: '/proveedores', label: 'Proveedores', icon: Truck, need: 'expenses', keywords: 'contactos maderería' },
    { to: '/inventario', label: 'Inventario', hint: 'productos que vendes', icon: Package, keywords: 'existencias stock' },
  ] },
  { title: 'Dinero', color: 'c-green', items: [
    { to: '/mi-dinero', label: 'Mi dinero', hint: 'tu sueldo y tus gastos', icon: PiggyBank, need: 'owner', keywords: 'sueldo personal ahorro' },
    { to: '/corte', label: 'Corte de caja', hint: 'y meta del mes', icon: Wallet, need: 'balance', keywords: 'cierre meta efectivo' },
    { to: '/pagos', label: 'Pagos fijos', hint: 'renta, luz, sueldos', icon: CalendarClock, need: 'expenses', keywords: 'gastos mensuales recibos' },
    { to: '/estadisticas', label: 'Estadísticas', icon: ChartLine, need: 'balance', keywords: 'reportes ganancias gráficas' },
  ] },
  { title: 'Ajustes', color: 'c-gray', items: [
    { to: '/negocio', label: 'Datos del negocio', hint: 'y precios del cotizador', icon: Tag, need: 'owner', keywords: 'logo precios costos dirección cuenta banco' },
    { to: '/horas', label: 'Horas del equipo', hint: 'entrada y pago', icon: Clock, need: 'owner', keywords: 'nómina raya sueldo asistencia checador salida' },
    { to: '/empleados', label: 'Empleados', hint: 'quién entra y qué ve', icon: UserCog, need: 'owner', keywords: 'pin usuarios permisos claves' },
    { to: '/negocios', label: 'Mis negocios', icon: Store, need: 'owner', keywords: 'cambiar sucursal' },
    { to: '/papelera', label: 'Papelera', hint: 'lo borrado y cambios', icon: Trash2, need: 'owner', keywords: 'borrado recuperar historial restaurar' },
  ] },
]

/** Rutas del menú que son pestaña de abajo: no llevan migaja. */
export const MENU_TABS = ['/cotizador']
