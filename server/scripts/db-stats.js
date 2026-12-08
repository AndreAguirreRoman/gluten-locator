import 'dotenv/config';
import mongoose from 'mongoose';
const uri = process.env.MONGODB_URI || process.env.MONGO_URI || Object.entries(process.env).find(([k,v])=>/^mongodb/.test(v||''))?.[1];
await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
const db = mongoose.connection.db;
const s = await db.stats();
console.log({ db: db.databaseName, dataMB: (s.dataSize/1e6).toFixed(1), storageMB: (s.storageSize/1e6).toFixed(1), indexMB: (s.indexSize/1e6).toFixed(1), totalMB: ((s.storageSize+s.indexSize)/1e6).toFixed(1) });
const c = await db.command({ collStats: 'products' });
console.log({ count: c.count, avgObjBytes: c.avgObjSize, indexes: c.indexSizes });
try { await db.collection('__write_test').insertOne({ t: new Date() }); console.log('write ok'); await db.collection('__write_test').drop(); } catch (e) { console.log('WRITE FAILED:', e.code, e.message); }
await mongoose.disconnect();
