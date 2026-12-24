import { Entity, Index } from 'typeorm';
import { col, RowBase } from './base';

@Entity('patients')
export class PatientRow extends RowBase {
  @Index({ unique: true })
  @col.int()
  cardNo: number;
  @col.text() lastName: string;
  @col.text() firstName: string;
  @col.text(true) middleName: string | null;
  @col.date() birthDate: string;
  @col.code(1) sex: string;
  @col.text() phone: string;
  @col.text() address: string;
  @col.code(10, true) bloodGroup: string | null;
  @col.code(1, true) rh: string | null;
  @col.text(true) allergies: string | null;
  @col.text(true) workplace: string | null;
  @col.text(true) note: string | null;
  @col.code(20, true) source: string | null;
  @col.text(true) sourceNote: string | null;
  @col.time() createdAt: Date;
  @col.ref() createdBy: string;
}

@Entity('visits')
@Index(['doctorId', 'date'])
export class VisitRow extends RowBase {
  @Index()
  @col.ref()
  patientId: string;
  @col.ref() doctorId: string;
  @col.int() queueNo: number;
  @Index()
  @col.date()
  date: string;
  @col.time() createdAt: Date;
  @col.ref() createdBy: string;
  @col.bool() followUp: boolean;
  @col.code(20, true) intent: string | null;
  @col.int() price: number;
  @col.code(10) payment: string;
  @col.code(20) status: string;
  @col.time(true) startedAt: Date | null;
  @col.time(true) finishedAt: Date | null;
  @col.text(true) complaints: string | null;
  @col.text(true) anamnesis: string | null;
  @col.text(true) examination: string | null;
  @col.json(true) vitals: unknown;
  @col.json() diagnoses: unknown;
  @col.text(true) recommendations: string | null;
  @col.date(true) nextVisitDate: string | null;
  @col.ref(true) stayId: string | null;
}

@Entity('orders')
export class OrderRow extends RowBase {
  @Index({ unique: true })
  @col.int()
  no: number;
  @Index()
  @col.ref()
  patientId: string;
  @col.ref() serviceId: string;
  @Index()
  @col.ref()
  category: string;
  @col.json() title: unknown;
  @col.int() unitPrice: number;
  @col.int() qty: number;
  @col.int(true) units: number | null;
  @col.int() total: number;
  @col.time() createdAt: Date;
  @col.ref() orderedBy: string;
  @col.ref(true) visitId: string | null;
  @Index()
  @col.ref(true)
  stayId: string | null;
  @col.code(10) billing: string;
  @col.bool() paid: boolean;
  @Index()
  @col.code(20)
  status: string;
  @col.ref(true) executorId: string | null;
  @col.time(true) startedAt: Date | null;
  @col.time(true) doneAt: Date | null;
  @col.text(true) note: string | null;
  @col.json(true) lab: unknown;
  @col.json(true) protocol: unknown;
  @col.json(true) sessions: unknown;
}

@Entity('payments')
export class PaymentRow extends RowBase {
  @Index({ unique: true })
  @col.int()
  no: number;
  @Index()
  @col.ref()
  patientId: string;
  @col.int() amount: number;
  @col.code(10) method: string;
  @col.json(true) split: unknown;
  @col.int(true) subtotal: number | null;
  @col.json(true) discount: unknown;
  @Index()
  @col.time()
  createdAt: Date;
  @col.ref() cashierId: string;
  @col.json() lines: unknown;
  @col.ref(true) stayId: string | null;
}

@Entity('stays')
export class StayRow extends RowBase {
  @Index({ unique: true })
  @col.int()
  no: number;
  @Index()
  @col.ref()
  patientId: string;
  @col.ref() doctorId: string;
  @col.ref(true) visitId: string | null;
  @col.time() admittedAt: Date;
  @col.time(true) dischargedAt: Date | null;
  @Index()
  @col.code(20)
  status: string;
  @col.bool() dayCare: boolean;
  @col.bool() withCompanion: boolean;
  @col.bool() emergency: boolean;
  @col.code(20) transport: string;
  @col.json() beds: unknown;
  @col.json() admissionDiagnosis: unknown;
  @col.json(true) finalDiagnosis: unknown;
  @col.code(20, true) outcome: string | null;
  @col.json() diary: unknown;
  @col.json(true) exams: unknown;
  @col.bool() settled: boolean;
  @col.ref(true) paymentId: string | null;
}

@Entity('prescriptions')
export class PrescriptionRow extends RowBase {
  @Index()
  @col.ref()
  patientId: string;
  @col.ref() doctorId: string;
  @col.ref(true) visitId: string | null;
  @Index()
  @col.ref(true)
  stayId: string | null;
  @col.time() createdAt: Date;
  @col.text() drug: string;
  @col.text() dose: string;
  @col.code(20) route: string;
  @col.json() times: unknown;
  @col.date() startDate: string;
  @col.int() days: number;
  @col.text(true) note: string | null;
  @col.code(10) status: string;
  @col.time(true) stoppedAt: Date | null;
  @col.ref(true) replacesId: string | null;
}

/** id = `${prescriptionId}|${date}|${time}` */
@Entity('task_marks')
export class TaskMarkRow extends RowBase {
  @Index()
  @col.ref()
  prescriptionId: string;
  @Index()
  @col.date()
  date: string;
  @col.code(5) time: string;
  @col.code(10) status: string;
  @col.ref() nurseId: string;
  @col.time() at: Date;
  @col.text(true) note: string | null;
  @col.ref(true) editedBy: string | null;
  @col.time(true) editedAt: Date | null;
  @col.text(true) editNote: string | null;
}

@Entity('nurse_shifts')
export class ShiftRow extends RowBase {
  @Index()
  @col.ref()
  nurseId: string;
  @col.time() openedAt: Date;
  @col.time(true) closedAt: Date | null;
  @col.text(true) note: string | null;
  @col.ref(true) closedBy: string | null;
}

@Entity('payrolls')
@Index(['month', 'staffId'], { unique: true })
export class PayrollRecordRow extends RowBase {
  @col.code(7) month: string;
  @col.ref() staffId: string;
  @col.num() percent: number;
  @col.json(true) referralPercents: unknown;
  @col.num(true) referralPercent: number | null;
  @col.int() base: number;
  @col.int() amount: number;
  @col.json() parts: unknown;
  @col.time() closedAt: Date;
  @col.ref() closedBy: string;
  @col.time(true) paidAt: Date | null;
  @col.ref(true) paidBy: string | null;
}
