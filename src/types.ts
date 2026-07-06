export type AuthResponse = {
  assigned_number?: string;
  error?: string;
};

export type WsMessage = {
  type: string;
  roomId?: string;
  peerId?: string;
  offer?: RTCSessionDescriptionInit;
  answer?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
  [key: string]: any;
};

export type CallRecord = {
  id: string;
  number: string;
  direction: 'incoming' | 'outgoing';
  timestamp: number;
  duration: number;
  status: 'completed' | 'missed' | 'rejected';
};
