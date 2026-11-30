
import React, { useState } from 'react';
import { Save, X, DollarSign, User, Briefcase, Anchor, ShieldCheck } from 'lucide-react';
import { Division } from '../types';

interface NewContractProps {
  onSave: (data: any) => void;
  onCancel: () => void;
  currentDivision?: Division;
}

const NewContract: React.FC<NewContractProps> = ({ onSave, onCancel, currentDivision = 'marine' }) => {
  const [division, setDivision] = useState<'marine' | 'fencing'>(currentDivision === 'fencing' ? 'fencing' : 'marine');
  const [formData, setFormData] = useState({
    name: '',
    client: '',
    totalAmount: 0,
    startDate: new Date().toISOString().split('T')[0],
    status: 'Signed',
    division: currentDivision === 'fencing' ? 'fencing' : 'marine'
  });

  const isFencing = division === 'fencing';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name || !formData.client || formData.totalAmount <= 0) {
      alert("Please fill in all required fields.");
      return;
    }
    onSave({ ...formData, division });
  };

  return (
    <div className="bg-white rounded-[2rem] shadow-2xl border border-gray-100 overflow-hidden max-w-3xl mx-auto">
      <div className={`p-8 border-b border-gray-50 bg-[#0a192f] text-white flex justify-between items-center transition-colors`}>
        <div className="flex items-center gap-4">
          <div className={`p-3 rounded-2xl ${isFencing ? 'bg-gradient-to-br from-emerald-400 to-teal-500 text-[#0a192f]' : 'bg-cyan-400 text-[#0a192f]'}`}>
            {isFencing ? <ShieldCheck className="w-7 h-7" /> : <Anchor className="w-7 h-7" />}
          </div>
          <div>
            <h2 className="text-2xl font-black tracking-tight uppercase">
              {isFencing ? 'New Fencing Contract' : 'New Service Contract'}
            </h2>
            <p className={`text-[10px] font-bold tracking-[0.3em] uppercase ${isFencing ? 'text-emerald-400' : 'text-cyan-400'}`}>
              {isFencing ? 'Coastal VA Fencing' : 'Coastal VA Marine Construction'}
            </p>
          </div>
        </div>
        <button onClick={onCancel} className="text-white/40 hover:text-white transition-colors cursor-pointer">
          <X className="w-8 h-8" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="p-10 space-y-8">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <div className="space-y-2 md:col-span-2">
            <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Company Division</label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setDivision('marine');
                  setFormData(prev => ({ ...prev, division: 'marine' }));
                }}
                className={`p-3 rounded-2xl border font-black text-xs uppercase flex items-center justify-center gap-2 transition-all cursor-pointer ${
                  division === 'marine'
                    ? 'bg-[#0a192f] text-cyan-400 border-[#0a192f] shadow-md scale-[1.01]'
                    : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <Anchor className="w-4 h-4" /> Marine Construction
              </button>
              <button
                type="button"
                onClick={() => {
                  setDivision('fencing');
                  setFormData(prev => ({ ...prev, division: 'fencing' }));
                }}
                className={`p-3 rounded-2xl border font-black text-xs uppercase flex items-center justify-center gap-2 transition-all cursor-pointer ${
                  division === 'fencing'
                    ? 'bg-gradient-to-r from-emerald-600 to-teal-700 text-white border-emerald-600 shadow-md scale-[1.01]'
                    : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <ShieldCheck className="w-4 h-4" /> Coastal VA Fencing
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">
              Project / Address
            </label>
            <div className="relative">
              <Briefcase className={`absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 ${isFencing ? 'text-emerald-600' : 'text-cyan-600'}`} />
              <input 
                type="text" 
                required 
                className={`w-full pl-12 pr-4 py-4 bg-slate-50 border-2 border-slate-50 rounded-2xl focus:bg-white transition-all outline-none font-semibold text-slate-700 ${isFencing ? 'focus:border-emerald-400' : 'focus:border-cyan-400'}`} 
                placeholder={isFencing ? "e.g. 123 Ocean Dr Fence Installation" : "e.g. Virginia Beach Dock"} 
                value={formData.name} 
                onChange={e => setFormData({...formData, name: e.target.value})} 
              />
            </div>
          </div>
          <div className="space-y-2">
            <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Client Full Name</label>
            <div className="relative">
              <User className={`absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 ${isFencing ? 'text-emerald-600' : 'text-cyan-600'}`} />
              <input 
                type="text" 
                required 
                className={`w-full pl-12 pr-4 py-4 bg-slate-50 border-2 border-slate-50 rounded-2xl focus:bg-white transition-all outline-none font-semibold text-slate-700 ${isFencing ? 'focus:border-emerald-400' : 'focus:border-cyan-400'}`} 
                placeholder="Client Name" 
                value={formData.client} 
                onChange={e => setFormData({...formData, client: e.target.value})} 
              />
            </div>
          </div>
          <div className="space-y-2">
            <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Contract Amount</label>
            <div className="relative">
              <DollarSign className={`absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 ${isFencing ? 'text-emerald-600' : 'text-cyan-600'}`} />
              <input 
                type="number" 
                required 
                className={`w-full pl-12 pr-4 py-4 bg-slate-50 border-2 border-slate-50 rounded-2xl focus:bg-white transition-all outline-none font-bold text-slate-900 text-xl ${isFencing ? 'focus:border-emerald-400' : 'focus:border-cyan-400'}`} 
                placeholder="0.00" 
                value={formData.totalAmount || ''} 
                onChange={e => setFormData({...formData, totalAmount: parseFloat(e.target.value) || 0})} 
              />
            </div>
          </div>
          <div className="space-y-2">
            <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Signing Date</label>
            <input 
              type="date" 
              required 
              className={`w-full px-6 py-4 bg-slate-50 border-2 border-slate-50 rounded-2xl focus:bg-white transition-all outline-none font-semibold text-slate-700 ${isFencing ? 'focus:border-emerald-400' : 'focus:border-cyan-400'}`} 
              value={formData.startDate} 
              onChange={e => setFormData({...formData, startDate: e.target.value})} 
            />
          </div>
        </div>
        <div className="pt-10 flex gap-4">
          <button type="button" onClick={onCancel} className="flex-1 px-8 py-4 border-2 border-slate-100 text-slate-400 rounded-2xl hover:bg-slate-50 transition-colors font-black uppercase tracking-widest cursor-pointer">Discard</button>
          <button 
            type="submit" 
            className={`flex-1 px-8 py-4 text-white rounded-2xl shadow-2xl transition-all font-black uppercase tracking-[0.2em] flex items-center justify-center gap-3 active:scale-95 cursor-pointer ${
              isFencing ? 'bg-emerald-600 hover:bg-emerald-500 shadow-emerald-600/20' : 'bg-cyan-600 hover:bg-cyan-500 shadow-cyan-600/20'
            }`}
          >
            <Save className="w-6 h-6" /> Save Contract
          </button>
        </div>
      </form>
    </div>
  );
};

export default NewContract;
