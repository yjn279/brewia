// 画面から使うデータ操作の入り口。端末内の SQLite（brewia.db）に対して、1 つずつ順に動く。
import { createSignal } from '../logic/signal';
import { getDb } from './connection';
import { createQueue } from './db';
import { createRepository, type Repository } from './repository';
import { createSync, runSync, type Provider, type Send, type Sync, type SyncResponse } from './sync';

let repository: Promise<Repository> | null = null;
const inOrder = createQueue();
const run = <T>(work: (repo: Repository) => Promise<T>): Promise<T> =>
  inOrder(async () => work(await (repository ??= getDb().then(createRepository))));

// 同期する記録（人、豆、プリセット、抽出、味わい）を書き換える操作。終えると onEdited に知らせる。
const edited = createSignal();
const edit = async <T>(work: (repo: Repository) => Promise<T>): Promise<T> => {
  const result = await run(work);
  edited.notify();
  return result;
};
export const onEdited = edited.subscribe;

export const listBeans = () => run((r) => r.listBeans());
export const getBean = (id: number) => run((r) => r.getBean(id));
export const createBean = (...a: Parameters<Repository['createBean']>) => edit((r) => r.createBean(...a));
export const updateBean = (...a: Parameters<Repository['updateBean']>) => edit((r) => r.updateBean(...a));
export const deleteBean = (id: number) => edit((r) => r.deleteBean(id));

export const listPeople = () => run((r) => r.listPeople());
export const createPerson = (name: string) => edit((r) => r.createPerson(name));
export const renamePerson = (...a: Parameters<Repository['renamePerson']>) => edit((r) => r.renamePerson(...a));
export const deletePerson = (id: number) => edit((r) => r.deletePerson(id));

export const listBrews = () => run((r) => r.listBrews());
export const getBrew = (id: number) => run((r) => r.getBrew(id));
export const createBrew = (...a: Parameters<Repository['createBrew']>) => edit((r) => r.createBrew(...a));
export const updateBrew = (...a: Parameters<Repository['updateBrew']>) => edit((r) => r.updateBrew(...a));
export const deleteBrew = (id: number) => edit((r) => r.deleteBrew(id));
export const reopenBrew = (...a: Parameters<Repository['reopenBrew']>) => edit((r) => r.reopenBrew(...a));
export const discardBrew = (id: number) => edit((r) => r.discardBrew(id));
export const saveInvite = (...a: Parameters<Repository['saveInvite']>) => run((r) => r.saveInvite(...a));
export const deleteInvite = (...a: Parameters<Repository['deleteInvite']>) => run((r) => r.deleteInvite(...a));
export const receiveAnswer = (...a: Parameters<Repository['receiveAnswer']>) => edit((r) => r.receiveAnswer(...a));

export const listPresets = () => run((r) => r.listPresets());
export const createFirstPreset = (...a: Parameters<Repository['createFirstPreset']>) => edit((r) => r.createFirstPreset(...a));
export const createPreset = (...a: Parameters<Repository['createPreset']>) => edit((r) => r.createPreset(...a));
export const updatePreset = (...a: Parameters<Repository['updatePreset']>) => edit((r) => r.updatePreset(...a));
export const deletePreset = (id: number) => edit((r) => r.deletePreset(id));
export const selectPreset = (id: number | null) => run((r) => r.selectPreset(id));

export const saveTimerSession = (...a: Parameters<Repository['saveTimerSession']>) => run((r) => r.saveTimerSession(...a));
export const loadTimerSession = () => run((r) => r.loadTimerSession());
export const clearTimerSession = () => run((r) => r.clearTimerSession());

export const clearAll = () => run((r) => r.clearAll());

// 同期。ログインと同期は、前の同期が終わってから始める。前のログインで待っていた返事を、次のログインのものとして取り込まないためである。
const inTurn = createQueue();
const step = <T>(work: (sync: Sync) => Promise<T>): Promise<T> => inOrder(async () => work(createSync(await getDb())));

export const startSync = (provider: Provider) => inTurn(() => step((s) => s.start(provider)));
export const absorb = (news: SyncResponse['news']) => step((s) => s.absorb(news));
export const stopSync = () => step((s) => s.stop());
export const syncStatus = () => step((s) => s.status());
export const sync = (send: Send) => inTurn(() => runSync(step, send));
export { EVERYTHING } from './sync';
export type { Provider, Send, SyncRequest, SyncResponse, SyncStatus } from './sync';
