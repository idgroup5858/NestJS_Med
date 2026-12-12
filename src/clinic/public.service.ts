import { Injectable } from '@nestjs/common';
import { ID_PATTERN } from '../common/dto';
import type { PublicResults } from '../domain/api';
import type { LabTest, Order, Patient, ProtocolTemplate, Service, ServiceCategoryDef, Staff } from '../domain/types';
import { StoreService } from '../store/store.service';

/**
 * Ochiq natija sahifasi (`/r/:ids`, blankadagi QR) — tokensiz. Faqat kerakli ma'lumot: bemorning familiyasi va
 * ismining bosh harfi, jinsi, tug'ilgan sanasi (me'yorlar yoshga bog'liq); telefon, manzil, izohlar yuborilmaydi.
 */
@Injectable()
export class PublicService {
  constructor(private readonly store: StoreService) {}

  async results(param: string): Promise<PublicResults> {
    const s = await this.store.settings();
    const settings = { name: s.name, legalName: s.legalName, address: s.address, phone: s.phone };
    const empty: PublicResults = { settings, db: { orders: [], patients: [], services: [], labTests: [], protocols: [], staff: [], categories: [] } };
    const ids = [...new Set(param.split(','))].filter((x) => ID_PATTERN.test(x)).slice(0, 50);
    if (!ids.length) return empty;
    const found = ((await this.store.read('orders', { ids })) as unknown as Order[]).filter((o) => o.status !== 'cancelled');
    // havoladagi tartibda, faqat birinchi buyurtma bemoriniki
    const ordered = ids.map((id) => found.find((o) => o.id === id)).filter((o): o is Order => !!o);
    const patientId = ordered[0]?.patientId;
    if (!patientId) return empty;
    // tayyor bo'lmagan natija (laborant/diagnost qoralamasi) ko'rsatilmaydi — sahifa faqat "tayyorlanmoqda" deydi
    const orders = ordered
      .filter((o) => o.patientId === patientId)
      .map(
        (o): Order => ({
          ...o,
          note: undefined,
          sessions: undefined,
          visitId: undefined,
          stayId: undefined,
          orderedBy: '',
          ...(o.status !== 'done' && { lab: undefined, protocol: undefined }),
        }),
      );
    const [p] = (await this.store.read('patients', { ids: [patientId] })) as unknown as Patient[];
    if (!p) return empty;
    const patient: Patient = {
      id: p.id,
      cardNo: 0,
      lastName: p.lastName,
      firstName: p.firstName.charAt(0),
      birthDate: p.birthDate,
      sex: p.sex,
      phone: '',
      address: '',
      createdAt: '',
      createdBy: '',
    };
    const serviceIds = [...new Set(orders.map((o) => o.serviceId))];
    const services = (await this.store.read('services', { ids: serviceIds })) as unknown as Service[];
    const labTestIds = services.map((x) => x.labTestId).filter((x): x is string => !!x);
    const protocolIds = services.flatMap((x) => x.protocolIds ?? []);
    const staffIds = [...new Set(orders.map((o) => o.executorId).filter((x): x is string => !!x))];
    const staff = ((await this.store.read('staff', { ids: staffIds })) as unknown as Staff[]).map(
      (x): Staff => ({ id: x.id, fullName: x.fullName, role: x.role, login: '', phone: '', active: x.active, createdAt: '' }),
    );
    return {
      settings,
      db: {
        orders,
        patients: [patient],
        services,
        labTests: (await this.store.read('labTests', { ids: labTestIds })) as unknown as LabTest[],
        protocols: (await this.store.read('protocols', { ids: protocolIds })) as unknown as ProtocolTemplate[],
        staff,
        categories: (await this.store.read('categories', 'all')) as unknown as ServiceCategoryDef[],
      },
    };
  }
}
