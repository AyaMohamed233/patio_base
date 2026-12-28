export enum ConnectionState {
  DISCONNECTED = 'DISCONNECTED',
  CONNECTING = 'CONNECTING',
  CONNECTED = 'CONNECTED',
  ERROR = 'ERROR',
}

export interface Service {
  title: string;
  description: string;
  icon: string;
}

export interface Project {
  name: string;
  type: string;
  location: string;
  area: string;
}