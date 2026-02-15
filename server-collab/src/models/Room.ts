import mongoose, { Document, Schema } from 'mongoose';
import { Buffer } from 'buffer';

interface IRoom extends Document {
  roomId: string;
  data: Buffer; // YJS Update Binary
  activeUsers: number;
  ownerId?: string; // Clerk User ID
  title?: string;
}

const RoomSchema: Schema = new Schema({
  roomId: { type: String, required: true, unique: true },
  data: { type: Buffer, default: Buffer.from([]) },
  activeUsers: { type: Number, default: 0 },
  ownerId: { type: String, required: false, index: true }, // Index for fast lookup
  title: { type: String, default: 'Untitled Project' }
}, { timestamps: true });

export default mongoose.model<IRoom>('Room', RoomSchema);