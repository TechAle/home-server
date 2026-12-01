import type {FoundryStatus, OkResponse} from '../types/api';
import {request} from './client';

export function fetchFoundryStatus(): Promise<FoundryStatus> {
  return request<FoundryStatus>('/foundry/status');
}

export function startFoundry(): Promise<OkResponse> {
  return request<OkResponse>('/foundry/start', {method: 'POST'});
}

export function restartFoundry(): Promise<OkResponse> {
  return request<OkResponse>('/foundry/restart', {method: 'POST'});
}
