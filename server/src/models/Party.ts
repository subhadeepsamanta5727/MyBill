import mongoose, { Schema, type Document } from 'mongoose';
import type { PartyType } from '../shared/index.js';

export interface IParty extends Document {
  name: string;
  type: PartyType;
  phone: string;
  email: string;
  address: string;
  gstin: string;
  stateCode: string;
  openingBalancePaise: number;
  currentBalancePaise: number; // positive = receivable, negative = payable
  createdAt: Date;
  updatedAt: Date;
}

const partySchema = new Schema<IParty>(
  {
    name: { type: String, required: true, trim: true, index: true },
    type: { type: String, enum: ['CUSTOMER', 'SUPPLIER', 'BOTH'], default: 'CUSTOMER' },
    phone: { type: String, default: '', trim: true, index: true },
    email: { type: String, default: '', trim: true },
    address: { type: String, default: '', trim: true },
    gstin: { type: String, default: '', uppercase: true, trim: true },
    stateCode: { type: String, required: true, default: '27' },
    openingBalancePaise: { type: Number, default: 0 },
    currentBalancePaise: { type: Number, default: 0 },
  },
  { timestamps: true }
);

partySchema.index({ type: 1, name: 1 });
partySchema.index({ currentBalancePaise: 1, name: 1 });

export const Party = mongoose.model<IParty>('Party', partySchema);
