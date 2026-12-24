import Dexie, { type EntityTable } from 'dexie'
import { markRemote, outboxMiddleware } from '../sync/outbox'
import type { OutboxEntry, SyncStateRow } from '../sync/tables'
import { citaDeLaNube } from './citaNube'
import { arreglaClaves } from './claves'
import type { Doc } from './docs'
import type { Appointment, Business, Category, Contact, Employee, Meta, Order, OrderItem, Payment, Product, ProductVariant, Purchase, PurchaseItem, Quote, QuoteItem, StockMovement, Transaction, TransactionItem } from './types'

export class AppDB extends Dexie {
  business!: EntityTable<Business, 'id'>
  meta!: EntityTable<Meta, 'key'>
  category!: EntityTable<Category, 'id'>
  contact!: EntityTable<Contact, 'id'>
  // `txn` y no `transaction`: Dexie ya tiene un método db.transaction().
  txn!: EntityTable<Transaction, 'id'>
  txnItem!: EntityTable<TransactionItem, 'id'>
  payment!: EntityTable<Payment, 'id'>
  quote!: EntityTable<Quote, 'id'>
  order!: EntityTable<Order, 'id'>
  orderItem!: EntityTable<OrderItem, 'id'>
  purchase!: EntityTable<Purchase, 'id'>
  purchaseItem!: EntityTable<PurchaseItem, 'id'>
  quoteItem!: EntityTable<QuoteItem, 'id'>
  product!: EntityTable<Product, 'id'>
  productVariant!: EntityTable<ProductVariant, 'id'>
  stockMovement!: EntityTable<StockMovement, 'id'>
  // Empleados (con su PIN), citas y guardados viajan a la nube y van en la copia de seguridad, como lo demás.
  employee!: EntityTable<Employee, 'id'>
  appointment!: EntityTable<Appointment, 'id'>
  doc!: EntityTable<Doc, 'id'>
  // T15: solo de este dispositivo (ni se sincronizan ni van en la copia de seguridad).
  outbox!: EntityTable<OutboxEntry, 'seq'>
  syncState!: EntityTable<SyncStateRow, 'key'>

  // El nombre interno 'mi-negocio' se conserva aunque la app ahora se llame Houselite: cambiarlo dejaría sin acceso los datos ya guardados.
  constructor(name = 'mi-negocio') {
    super(name)
    // Versión 1: solo negocio. Las demás tablas se añaden en sus tareas (T2+),
    // siempre con una versión nueva para no perder datos.
    this.version(1).stores({
      business: 'id',
      meta: 'key',
    })
    // Versión 2 (T2): inventario.
    this.version(2).stores({
      category: 'id, [businessId+kind]',
      product: 'id, [businessId+name], [businessId+barcode], categoryId',
      stockMovement: 'id, productId, transactionId, [productId+createdAt]',
    })
    // Versión 3 (T3): clientes y proveedores.
    this.version(3).stores({
      contact: 'id, [businessId+type], name, phone',
    })
    // Versión 4 (T4): ventas y gastos.
    this.version(4).stores({
      txn: 'id, [businessId+date], [businessId+type], contactId, status',
      txnItem: 'id, transactionId, productId',
    })
    // Versión 5 (T6): abonos y pagos de deudas.
    this.version(5).stores({
      payment: 'id, transactionId, contactId, batchId, [businessId+date]',
    })
    // Versión 6 (T8): cotizaciones.
    this.version(6).stores({
      quote: 'id, [businessId+status], [businessId+number], contactId',
      quoteItem: 'id, quoteId',
    })
    // Versión 7 (T9): compras a proveedores.
    this.version(7).stores({
      purchase: 'id, [businessId+date], supplierId, transactionId',
      purchaseItem: 'id, purchaseId, productId',
    })
    // Versión 8 (T11): variantes de producto.
    this.version(8).stores({
      productVariant: 'id, productId, businessId, [businessId+barcode]',
    })
    // Versión 9 (T12): pedidos.
    this.version(9).stores({
      order: 'id, [businessId+status], [businessId+number]',
      orderItem: 'id, orderId',
    })
    // Versión 10 (T15): cola de cambios por subir y estado de la sincronización.
    this.version(10).stores({
      outbox: '++seq, [tbl+rowId]',
      syncState: 'key',
    })
    // Versión 11 (T13): empleados con PIN.
    this.version(11).stores({
      employee: 'id, businessId',
    })
    // Versión 12: agenda de visitas e instalaciones.
    this.version(12).stores({
      appointment: 'id, businessId, [businessId+date]',
    })
    // Versión 13: planos, diseños, casas y despieces, cada uno en su fila (antes dentro del negocio).
    this.version(13).stores({
      doc: 'id, businessId, [businessId+kind]',
    })
    // Cada escritura en una tabla sincronizada se anota en `outbox` en la misma transacción.
    this.use(outboxMiddleware)
    // Los recordatorios que se bajaron antes de actualizar la app quedaron como «otro» con su marca, y esa fila no vuelve a
    // bajar. Se arreglan al abrir, sin volver a subirlos: en la nube ya están bien.
    this.on('ready', async () => {
      const viejas = await this.appointment.filter((a) => 'recordatorio' in a).toArray()
      if (!viejas.length) return
      await this.transaction('rw', this.appointment, async () => {
        markRemote(Dexie.currentTransaction.idbtrans)
        await this.appointment.bulkPut(viejas.map((a) => citaDeLaNube(a as Appointment & Record<string, unknown>)))
      })
    }, true)
    // Antes que cualquier pantalla: los guardados con clave corta no subían a la nube. Si algo falla, la app abre igual.
    this.on('ready', async () => { await arreglaClaves(this).catch(() => 0) }, true)
  }
}

export const db = new AppDB()
