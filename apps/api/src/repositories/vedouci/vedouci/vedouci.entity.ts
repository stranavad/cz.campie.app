import type { InferSelectModel } from 'drizzle-orm';

import type { Encrypted } from '../../../core/encryption/cipher.ts';
import type { vedouci } from '../../../db/schema.ts';

export type VedouciSelectModel = InferSelectModel<typeof vedouci>;

export class VedouciEntity {
  public readonly id: string;
  public readonly organisationId: string;
  public readonly campId: string;
  public readonly firstName: string;
  public readonly lastName: string;
  public readonly role: string | null;
  public readonly birthDate: string | null;
  public readonly encryptedBirthNumber: Encrypted | null;
  public readonly address: string | null;
  public readonly email: string | null;
  public readonly phone: string | null;
  public readonly bankAccount: string | null;
  public readonly createdAt: Date;
  public readonly updatedAt: Date;

  constructor(row: VedouciSelectModel) {
    this.id = row.id;
    this.organisationId = row.organisationId;
    this.campId = row.campId;
    this.firstName = row.firstName;
    this.lastName = row.lastName;
    this.role = row.role;
    this.birthDate = row.birthDate;
    this.encryptedBirthNumber = row.encryptedBirthNumber;
    this.address = row.address;
    this.email = row.email;
    this.phone = row.phone;
    this.bankAccount = row.bankAccount;
    this.createdAt = row.createdAt;
    this.updatedAt = row.updatedAt;
  }
}
