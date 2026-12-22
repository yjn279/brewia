// 画面から使うデータ操作の入り口。端末内の SQLite（brewia.db）に対して動く。
import { getDb } from './connection';
import { createRepository, type Repository } from './repository';

let repository: Promise<Repository> | null = null;
const repo = (): Promise<Repository> => (repository ??= getDb().then(createRepository));

export const listBeans = () => repo().then((r) => r.listBeans());
export const getBean = (id: number) => repo().then((r) => r.getBean(id));
export const createBean = (...a: Parameters<Repository['createBean']>) => repo().then((r) => r.createBean(...a));
export const updateBean = (...a: Parameters<Repository['updateBean']>) => repo().then((r) => r.updateBean(...a));
export const deleteBean = (id: number) => repo().then((r) => r.deleteBean(id));

export const listBrews = () => repo().then((r) => r.listBrews());
export const getBrew = (id: number) => repo().then((r) => r.getBrew(id));
export const createBrew = (...a: Parameters<Repository['createBrew']>) => repo().then((r) => r.createBrew(...a));
export const updateBrew = (...a: Parameters<Repository['updateBrew']>) => repo().then((r) => r.updateBrew(...a));
export const deleteBrew = (id: number) => repo().then((r) => r.deleteBrew(id));
export const shareGuest = (...a: Parameters<Repository['shareGuest']>) => repo().then((r) => r.shareGuest(...a));
export const receiveGuest = (...a: Parameters<Repository['receiveGuest']>) => repo().then((r) => r.receiveGuest(...a));
export const listGuestNames = () => repo().then((r) => r.listGuestNames());

export const saveTimerSession = (...a: Parameters<Repository['saveTimerSession']>) => repo().then((r) => r.saveTimerSession(...a));
export const loadTimerSession = () => repo().then((r) => r.loadTimerSession());
export const clearTimerSession = () => repo().then((r) => r.clearTimerSession());

export const clearAll = () => repo().then((r) => r.clearAll());
