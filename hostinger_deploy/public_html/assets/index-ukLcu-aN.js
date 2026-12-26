const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["assets/Dashboard-DYDzM736.js","assets/vendor-react-c6n5-Kr1.js","assets/vendor-icons-BaRrsmSm.js","assets/ProjectSearch-lq3Zgobd.js","assets/vendor-pdf-DIMpE9gO.js","assets/NewContract-DWfx_SOU.js","assets/PaymentsMade-tjoAm1jb.js","assets/QuoteGenerator-B9gPWZoT.js","assets/pricingCalculator-BDCAPQA6.js","assets/vendor-supabase-CDGuCRB-.js","assets/UserManagement-DdOqSXhL.js","assets/InvoiceView-DM6WUAkr.js","assets/PaymentForm-BqRXLMmc.js","assets/Schedule-DpTiKQai.js","assets/CompletedProjects-C07P8GHT.js","assets/ActiveProjects-DC_e70rZ.js","assets/PendingProjects-DbyjGy47.js"])))=>i.map(i=>d[i]);
import{j as i,R as At,r as _,a as Ut}from"./vendor-react-c6n5-Kr1.js";import{_ as W}from"./vendor-pdf-DIMpE9gO.js";import{H as Ct,C as Dt,F as kt,a as Ot,T as Lt,b as Rt,c as Tt,d as Pt,P as Bt,S as zt,U as Mt,e as fe,f as Vt,X as $t,A as Ze,E as Ht,L as Gt,g as Wt,R as qt,M as Jt,h as Je,i as Kt}from"./vendor-icons-BaRrsmSm.js";import{c as Qt}from"./vendor-supabase-CDGuCRB-.js";(function(){const t=document.createElement("link").relList;if(t&&t.supports&&t.supports("modulepreload"))return;for(const o of document.querySelectorAll('link[rel="modulepreload"]'))n(o);new MutationObserver(o=>{for(const c of o)if(c.type==="childList")for(const a of c.addedNodes)a.tagName==="LINK"&&a.rel==="modulepreload"&&n(a)}).observe(document,{childList:!0,subtree:!0});function s(o){const c={};return o.integrity&&(c.integrity=o.integrity),o.referrerPolicy&&(c.referrerPolicy=o.referrerPolicy),o.crossOrigin==="use-credentials"?c.credentials="include":o.crossOrigin==="anonymous"?c.credentials="omit":c.credentials="same-origin",c}function n(o){if(o.ep)return;o.ep=!0;const c=s(o);fetch(o.href,c)}})();const Ee=e=>{if(!e)return"marine";if(e.division==="fencing")return"fencing";if(e.division==="marine")return"marine";if(e.pm_data)try{const t=typeof e.pm_data=="string"?JSON.parse(e.pm_data):e.pm_data;if((t==null?void 0:t.division)==="fencing")return"fencing";if((t==null?void 0:t.division)==="marine")return"marine";if(t!=null&&t.projectType&&typeof t.projectType=="string"&&t.projectType.toLowerCase().includes("fence")||t!=null&&t.title&&typeof t.title=="string"&&/fence|fencing/i.test(t.title))return"fencing"}catch{}return e.name&&/fence|fencing/i.test(e.name)?"fencing":"marine"},Ce=["Home","Quotes","Invoices","Payments Made","Active Projects","Sign Contracts","Completed Projects","Schedule","New Contract","Project Search","User Management"],ie={allowedViews:[...Ce],allowedDivisions:["marine","fencing"],canViewFinancials:!0,canCreateQuotes:!0,canEditProjects:!0},Yt=e=>{const t=(e.username||"").toLowerCase().trim();return t==="admin"?{...ie,allowedViews:[...Ce],allowedDivisions:["marine","fencing"]}:t==="alex"||t==="kelvin"||t==="kevin"?{allowedViews:["Schedule"],allowedDivisions:["marine","fencing"],canViewFinancials:!1,canCreateQuotes:!1,canEditProjects:!0}:e.role==="Admin"?{...ie,allowedViews:[...Ce],allowedDivisions:["marine","fencing"]}:e.role==="Editor"?{allowedViews:["Schedule","Quotes"],allowedDivisions:["marine","fencing"],canViewFinancials:!1,canCreateQuotes:!0,canEditProjects:!0}:{allowedViews:["Schedule"],allowedDivisions:["marine","fencing"],canViewFinancials:!1,canCreateQuotes:!1,canEditProjects:!1}},Ae=(e,t)=>{if(!e)return ie;const s=(e.username||"").toLowerCase().trim();if(s==="admin")return ie;const n=(t==null?void 0:t[s])||(t==null?void 0:t[e.id])||e.permissions;if(n){const o=Array.isArray(n.allowedViews)&&n.allowedViews.length>0?[...n.allowedViews]:["Schedule"],c=n.canCreateQuotes?o.includes("Quotes")?o:[...o,"Quotes"]:o.filter(f=>f!=="Quotes"),a=c.length>0?c:["Schedule"],u=Array.isArray(n.allowedDivisions)&&n.allowedDivisions.length>0?n.allowedDivisions:["marine","fencing"];return{allowedViews:a,allowedDivisions:u,canViewFinancials:!!n.canViewFinancials,canCreateQuotes:!!n.canCreateQuotes,canEditProjects:!!n.canEditProjects}}return Yt(e)},Zt=["Home","Invoices","Payments Made","Active Projects","Sign Contracts","Completed Projects","New Contract","Project Search"],Xt=({activeView:e,onViewChange:t,onLogout:s,userName:n,isOpen:o,onClose:c,currentUser:a,userPermissions:u,currentDivision:f,onDivisionChange:h})=>{const p=u||ie,S=F=>!(!p.allowedViews.includes(F)||F==="Quotes"&&!p.canCreateQuotes||Zt.includes(F)&&!p.canViewFinancials),I=[{id:"Home",label:"Dashboard",icon:Ct},{id:"Quotes",label:"AI Estimator",icon:Dt},{id:"Invoices",label:"Invoices",icon:kt},{id:"Payments Made",label:"Payment History",icon:Ot},{id:"Active Projects",label:"Active Projects",icon:Lt},{id:"Sign Contracts",label:"Sign Contracts",icon:Rt},{id:"Completed Projects",label:"Completed Projects",icon:Tt},{id:"Schedule",label:"Schedule",icon:Pt}].filter(F=>S(F.id)),j=[{id:"New Contract",label:"New Contract",icon:Bt},{id:"Project Search",label:"Project Control",icon:zt},{id:"User Management",label:"User Settings",icon:Mt}].filter(F=>S(F.id)),k=p.allowedDivisions.includes("marine"),E=p.allowedDivisions.includes("fencing"),B=F=>(F||"A").split(" ").map(x=>x[0]).join("").toUpperCase().substring(0,2),z=f==="fencing";return i.jsxs(i.Fragment,{children:[o&&i.jsx("div",{className:"fixed inset-0 bg-black/50 z-40 md:hidden backdrop-blur-sm",onClick:c}),i.jsxs("div",{className:`w-64 bg-[#0a192f] h-screen flex flex-col text-white fixed left-0 top-0 shadow-2xl border-r border-cyan-900/30 overflow-y-auto z-50 print:hidden transition-transform duration-300 ease-in-out ${o?"translate-x-0":"-translate-x-full"} md:translate-x-0`,children:[i.jsxs("div",{className:"p-6 flex items-center justify-between border-b border-cyan-900/30",children:[i.jsxs("div",{className:"flex items-center gap-3",children:[i.jsx("div",{className:`p-1.5 rounded-lg ${z?"bg-gradient-to-br from-emerald-400 to-teal-500":"bg-cyan-500"}`,children:z?i.jsx(fe,{className:"w-5 h-5 text-[#0a192f]"}):i.jsx(Vt,{className:"w-5 h-5 text-[#0a192f]"})}),i.jsxs("div",{className:"flex flex-col",children:[i.jsx("span",{className:`font-bold text-sm tracking-tight leading-none uppercase ${z?"text-emerald-400":"text-cyan-400"}`,children:"COASTAL VA"}),i.jsx("span",{className:"text-[10px] font-medium text-gray-400 tracking-widest uppercase",children:z?"Fencing":"Marine Construction"})]})]}),i.jsx("button",{onClick:c,className:"md:hidden text-white/50 hover:text-white",children:i.jsx($t,{className:"w-6 h-6"})})]}),i.jsxs("div",{className:"p-3 border-b border-cyan-900/30 bg-black/20",children:[i.jsxs("div",{className:"text-[9px] font-black uppercase text-gray-400 tracking-[0.2em] px-2 mb-2 flex justify-between items-center",children:[i.jsx("span",{children:"Company Division"}),i.jsx("span",{className:`text-[8px] font-extrabold px-1.5 py-0.2 rounded ${z?"bg-emerald-500/20 text-emerald-300":"bg-cyan-500/20 text-cyan-300"}`,children:"Active"})]}),i.jsxs("div",{className:`grid ${k&&E?"grid-cols-2":"grid-cols-1"} gap-1.5 bg-black/40 p-1.5 rounded-2xl border border-white/10`,children:[k&&i.jsxs("button",{type:"button",onClick:()=>h("marine"),className:`py-2 px-1 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all ${f==="marine"?"bg-cyan-500 text-[#0a192f] shadow-lg shadow-cyan-500/20 font-black scale-[1.02]":"text-gray-400 hover:text-white hover:bg-white/5"}`,children:[i.jsx(Ze,{className:"w-3.5 h-3.5"}),i.jsx("span",{children:"Marine"})]}),E&&i.jsxs("button",{type:"button",onClick:()=>h("fencing"),className:`py-2 px-1 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all ${f==="fencing"?"bg-gradient-to-r from-emerald-500 to-teal-500 text-white shadow-lg shadow-emerald-500/20 font-black scale-[1.02]":"text-gray-400 hover:text-white hover:bg-white/5"}`,children:[i.jsx(fe,{className:"w-3.5 h-3.5"}),i.jsx("span",{children:"Fencing"})]})]})]}),i.jsxs("div",{className:"px-6 py-8 flex flex-col items-center",children:[i.jsx("div",{className:"w-16 h-16 bg-gradient-to-br from-cyan-400 to-blue-600 rounded-2xl flex items-center justify-center text-xl font-bold mb-4 shadow-xl shadow-cyan-500/20 ring-2 ring-cyan-400/30",children:B(n)}),i.jsx("h3",{className:"text-lg font-semibold text-white",children:n}),i.jsx("p",{className:"text-xs text-cyan-400/70 font-medium uppercase tracking-widest",children:(a==null?void 0:a.role)||"Administrator"})]}),i.jsxs("nav",{className:"flex-1 px-4 space-y-1",children:[i.jsx("div",{className:"text-[10px] font-bold text-gray-500 uppercase tracking-[0.2em] px-4 mb-2",children:"Main Menu"}),I.map(F=>{const x=e===F.id||F.id==="Sign Contracts"&&e==="Pending Projects";return i.jsxs("button",{onClick:()=>{t(F.id),c()},className:`w-full flex items-center gap-4 px-4 py-3 rounded-xl transition-all duration-300 ${x?"bg-cyan-600 text-white shadow-lg shadow-cyan-600/20":"text-gray-400 hover:bg-white/5 hover:text-cyan-400"}`,children:[i.jsx(F.icon,{className:`w-5 h-5 ${x?"text-white":"text-gray-400"}`}),i.jsx("span",{className:"font-medium text-sm",children:F.label})]},F.id)}),j.length>0&&i.jsxs("div",{className:"pt-8 pb-2",children:[i.jsx("div",{className:"text-[10px] font-bold text-gray-500 uppercase tracking-[0.2em] px-4 mb-2",children:"Administration"}),j.map(F=>i.jsxs("button",{onClick:()=>{t(F.id),c()},className:`w-full flex items-center gap-4 px-4 py-3 rounded-xl transition-all duration-300 ${e===F.id?"bg-blue-600 text-white shadow-lg shadow-blue-600/20":"text-gray-400 hover:bg-white/5 hover:text-blue-400"}`,children:[i.jsx(F.icon,{className:`w-5 h-5 ${e===F.id?"text-white":"text-gray-400"}`}),i.jsx("span",{className:"font-medium text-sm",children:F.label})]},F.id))]})]}),i.jsxs("div",{className:"p-4 mt-auto border-t border-cyan-900/30 bg-black/10",children:[i.jsxs("div",{className:"mb-4 px-4 text-center space-y-1",children:[i.jsxs("a",{href:"https://covamarineconstruction.com",target:"_blank",rel:"noopener noreferrer",className:"text-[9px] font-black text-cyan-500 hover:text-cyan-300 uppercase tracking-widest flex items-center justify-center gap-1 transition-colors",children:["covamarineconstruction.com ",i.jsx(Ht,{className:"w-2 h-2"})]}),i.jsx("div",{className:"text-[8px] font-bold text-gray-500 uppercase tracking-widest",children:"Build Version v2.10"})]}),i.jsxs("button",{className:"w-full flex items-center gap-4 px-4 py-3 rounded-xl text-gray-500 hover:bg-red-500/10 hover:text-red-400 transition-colors",onClick:s,children:[i.jsx(Gt,{className:"w-5 h-5"}),i.jsx("span",{className:"font-medium text-sm",children:"Logout"})]})]})]})]})};class er extends At.Component{constructor(t){super(t),this.handleReset=()=>{try{localStorage.removeItem("cva_pricing_catalog"),localStorage.removeItem("cva_project_types")}catch(s){console.error(s)}this.setState({hasError:!1,error:null}),window.location.reload()},this.state={hasError:!1,error:null}}static getDerivedStateFromError(t){return{hasError:!0,error:t}}componentDidCatch(t,s){console.error("Uncaught error in view:",t,s)}render(){return this.state.hasError?i.jsxs("div",{className:"max-w-2xl mx-auto my-12 p-8 bg-white rounded-3xl shadow-xl border border-rose-100 text-center animate-in fade-in",children:[i.jsx("div",{className:"w-16 h-16 bg-rose-50 text-rose-500 rounded-2xl flex items-center justify-center mx-auto mb-4 border border-rose-200",children:i.jsx(Wt,{className:"w-8 h-8"})}),i.jsxs("h2",{className:"text-xl font-black text-slate-800 mb-2",children:["Ha ocurrido un problema al cargar ",this.props.viewName||"esta sección"]}),i.jsx("p",{className:"text-xs text-slate-500 mb-6 font-medium leading-relaxed max-w-md mx-auto",children:"Puede deberse a datos cacheados en el navegador o configuración previa. Presione el botón abajo para restaurar los valores y reintentar de inmediato."}),this.state.error&&i.jsx("div",{className:"bg-slate-50 p-3 rounded-xl text-[11px] text-slate-500 font-mono text-left mb-6 border border-slate-200 overflow-x-auto max-h-32",children:this.state.error.message}),i.jsxs("div",{className:"flex gap-3 justify-center",children:[i.jsx("button",{onClick:()=>this.setState({hasError:!1,error:null}),className:"px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all cursor-pointer",children:"Reintentar"}),i.jsxs("button",{onClick:this.handleReset,className:"px-6 py-2.5 bg-cyan-600 hover:bg-cyan-500 text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all shadow-lg shadow-cyan-600/20 flex items-center gap-2 cursor-pointer",children:[i.jsx(qt,{className:"w-4 h-4"})," Restaurar y Recargar"]})]})]}):this.props.children}}const tr="https://rgncndmcugxxucbutumr.supabase.co",rr="sb_publishable_xPWs8FtNppwrY-0BvwWBkg_Fv2LdZmQ",y=Qt(tr,rr,{auth:{persistSession:!1,autoRefreshToken:!1,detectSessionInUrl:!1,storageKey:"cva_noop_auth"}}),ne="project-photos";function Y(e){return!Number.isFinite(e)||e<=0?"0 KB":e<1024*1024?`${Math.max(1,Math.round(e/1024))} KB`:e>=1024*1024*1024?`${(e/(1024*1024*1024)).toFixed(2)} GB`:`${(e/(1024*1024)).toFixed(2)} MB`}function Xe(e){if(!e)return!1;if(e.mimeType&&e.mimeType.toLowerCase().startsWith("video/"))return!0;const t=`${e.name||""} ${e.url||""}`.toLowerCase();return/\.(mp4|mov|m4v|webm|avi|mkv|3gp|3g2|wmv|flv|mpeg|mpg|mts|m2ts|ogv)(\?|$|\s)/i.test(t)}function ar(e){if(!e||Xe(e))return!1;if(e.mimeType&&e.mimeType.toLowerCase().startsWith("image/"))return!0;const t=`${e.name||""} ${e.url||""}`.toLowerCase();return t.includes("data:image/")||t.includes("drive.google.com/thumbnail")?!0:/\.(jpe?g|png|webp|gif|bmp|avif|heic|heif|tiff?|dng|cr2|nef|arw)(\?|$|\s)/i.test(t)}function Oe(e){return e?Xe({name:e.name,mimeType:e.type}):!1}function et(e){return e?ar({name:e.name,mimeType:e.type}):!1}function se(e){if(e.type&&e.type.trim())return e.type;const t=(e.name||"").toLowerCase();return t.endsWith(".mp4")||t.endsWith(".m4v")?"video/mp4":t.endsWith(".mov")?"video/quicktime":t.endsWith(".webm")?"video/webm":t.endsWith(".avi")?"video/x-msvideo":t.endsWith(".mkv")?"video/x-matroska":t.endsWith(".3gp")?"video/3gpp":t.endsWith(".jpg")||t.endsWith(".jpeg")?"image/jpeg":t.endsWith(".png")?"image/png":t.endsWith(".webp")?"image/webp":t.endsWith(".heic")?"image/heic":t.endsWith(".heif")?"image/heif":t.endsWith(".pdf")?"application/pdf":"application/octet-stream"}function X(e,t=60){return(e||"file").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-zA-Z0-9._-]+/g,"_").replace(/_+/g,"_").replace(/^_|_$/g,"").slice(0,t)||"file"}async function tt(e,t=1400,s=.8){const n=e.type.startsWith("image/")||/\.(jpe?g|png|webp)$/i.test(e.name),o=/\.(heic|heif|dng|cr2|nef|arw|tiff?)$/i.test(e.name);if(!n||o||e.type==="image/gif"||e.type==="image/svg+xml"||e.size<120*1024)return{blob:e,fileName:e.name,mimeType:se(e),sizeLabel:Y(e.size),compressed:!1};try{const c=URL.createObjectURL(e);try{const a=await new Promise((k,E)=>{const B=new Image;B.onload=()=>k(B),B.onerror=z=>E(z),B.src=c});let u=a.naturalWidth||a.width,f=a.naturalHeight||a.height;(u>t||f>t)&&(u>=f?(f=Math.round(f*t/u),u=t):(u=Math.round(u*t/f),f=t));const h=document.createElement("canvas");h.width=u,h.height=f;const p=h.getContext("2d");if(!p)throw new Error("Canvas 2D context unavailable");p.fillStyle="#ffffff",p.fillRect(0,0,u,f),p.drawImage(a,0,0,u,f);const S=await new Promise(k=>h.toBlob(E=>k(E),"image/jpeg",s));if(!S)throw new Error("JPEG encoding failed");const j=`${e.name.replace(/\.[^.]+$/,"")||"photo"}.jpg`;return{blob:S,fileName:j,mimeType:"image/jpeg",sizeLabel:Y(S.size),compressed:!0}}finally{URL.revokeObjectURL(c)}}catch{return{blob:e,fileName:e.name,mimeType:se(e),sizeLabel:Y(e.size),compressed:!1}}}async function or(e,t=640){if(typeof document>"u"||!Oe(e))return null;const s=URL.createObjectURL(e);try{return await new Promise(n=>{const o=document.createElement("video");let c=!1;const a=h=>{c||(c=!0,clearTimeout(u),o.pause(),o.removeAttribute("src"),o.load(),n(h))},u=setTimeout(()=>a(null),3500);o.muted=!0,o.playsInline=!0,o.preload="metadata",o.crossOrigin="anonymous",o.onloadeddata=()=>{try{const h=Number.isFinite(o.duration)&&o.duration>.6?.5:0;h>0?o.currentTime=h:f()}catch{f()}};const f=()=>{try{let h=o.videoWidth||640,p=o.videoHeight||360;if(h<=0||p<=0){a(null);return}(h>t||p>t)&&(h>=p?(p=Math.round(p*t/h),h=t):(h=Math.round(h*t/p),p=t));const S=document.createElement("canvas");S.width=h,S.height=p;const I=S.getContext("2d");if(!I){a(null);return}I.drawImage(o,0,0,h,p),S.toBlob(j=>a(j),"image/jpeg",.78)}catch{a(null)}};o.onseeked=f,o.onerror=()=>a(null),o.src=s})}finally{URL.revokeObjectURL(s)}}async function ir(e,t,s,n){try{const o=X(e||"general",40),c=X(t,24).toLowerCase(),a=X(s.replace(/\.[^.]+$/,""),48),u=`${Date.now()}_${Math.random().toString(36).slice(2,6)}`,f=`${o}/${c}/thumb_${u}_${a}.jpg`,{error:h}=await y.storage.from(ne).upload(f,n,{contentType:"image/jpeg",cacheControl:"31536000",upsert:!1});if(h)return null;const{data:p}=y.storage.from(ne).getPublicUrl(f);return{url:p.publicUrl,storagePath:f}}catch{return null}}async function De(e,t,s,n){const o=n!=null&&n.skipCompression?{blob:s,fileName:s.name,mimeType:se(s),sizeLabel:Y(s.size)}:await tt(s,(n==null?void 0:n.maxDim)??1400,(n==null?void 0:n.quality)??.8),c=X(e||"general",40),a=X(t,24).toLowerCase(),u=X(o.fileName,60),f=`${Date.now()}_${Math.random().toString(36).slice(2,6)}`,h=`${c}/${a}/${f}_${u}`,{error:p}=await y.storage.from(ne).upload(h,o.blob,{contentType:o.mimeType,cacheControl:"31536000",upsert:!1});if(p)throw new Error(p.message||"Storage upload failed");const{data:S}=y.storage.from(ne).getPublicUrl(h);return{id:Math.random().toString(36).substring(2,10),name:o.fileName,folder:t,url:S.publicUrl,storagePath:h,mimeType:o.mimeType,size:o.sizeLabel,sizeBytes:o.blob.size,date:new Date().toISOString().split("T")[0],syncedToDrive:!1}}async function Vr(e,t,s,n){try{const c=await(await fetch(n)).blob(),a=new File([c],s,{type:c.type||"image/png"});return await De(e,t,a)}catch(o){return console.warn("Could not upload dataURL to Supabase Storage:",o),null}}async function $r(e){if(e)try{await y.storage.from(ne).remove([e])}catch(t){console.warn("Storage delete warning:",t)}}const ke="make_photos_webhook_url";function nr(){try{return localStorage.getItem(ke)||""}catch{return""}}async function Hr(){try{const{data:e,error:t}=await y.from("cva_settings").select("value").eq("key",ke).maybeSingle();if(!t&&e&&typeof e.value=="string"){try{localStorage.setItem(ke,e.value)}catch{}return e.value}}catch{}return nr()}const sr="https://script.google.com/macros/s/AKfycby4bt3bE9Pt7gIHIbzIgYkXEecOHmFFw7W2T652UUMkgawkEK5J_WSpzLL95TbBsOQm/exec",lr=3*1024*1024,cr=8*1024*1024,dr=2*1024*1024;function te(e){return e?/script\.google\.com\/macros\//i.test(e.trim()):!1}function ur(e){if(!e)return;const t=e.match(/\/folders\/([a-zA-Z0-9_-]+)/);return t?t[1]:void 0}async function ee(e,t){const s=(e||"").trim();if(!s)return{ok:!1,error:"No Google Drive URL configured"};const n=te(s),o=await fetch(s,{method:"POST",headers:{"Content-Type":n?"text/plain;charset=utf-8":"application/json"},redirect:"follow",body:JSON.stringify(t)}),c=await o.text();if(c&&c.trim().startsWith("{"))try{const a=JSON.parse(c);return{ok:a.ok!==!1,version:a.version,supportsResumableUpload:a.supportsResumableUpload,action:a.action,found:a.found,message:a.message,driveFolderId:a.driveFolderId||ur(a.driveFolderUrl||a.folderUrl||a.webViewLink),driveFolderUrl:a.driveFolderUrl||a.folderUrl||a.webViewLink,folderName:a.folderName,targetFolderId:a.targetFolderId,rootFolderName:a.rootFolderName,rootFolderUrl:a.rootFolderUrl,uploadUrl:a.uploadUrl,fileName:a.fileName,name:a.name,driveApiDisabled:a.driveApiDisabled,complete:a.complete,status:a.status,range:a.range,driveFileId:a.driveFileId,driveFileUrl:a.driveFileUrl,url:a.url,thumbnailUrl:a.thumbnailUrl,previewUrl:a.previewUrl,downloadUrl:a.downloadUrl,mimeType:a.mimeType,size:a.size,sizeBytes:a.sizeBytes,date:a.date,uploadedCount:a.uploadedCount,uploadedFiles:a.uploadedFiles,fileCount:a.fileCount,files:Array.isArray(a.files)?a.files:void 0,folderCount:a.folderCount,folders:Array.isArray(a.folders)?a.folders:void 0,error:a.error}}catch{}return o.ok?{ok:!0}:{ok:!1,error:`HTTP ${o.status}: ${c.slice(0,120)}`}}function mr(e){const t=new Uint8Array(e),s=32768;let n="";for(let o=0;o<t.length;o+=s){const c=t.subarray(o,Math.min(o+s,t.length));n+=String.fromCharCode.apply(null,Array.from(c))}return btoa(n)}function Le(e){if(!e)return null;const t=e.match(/bytes=\d+-(\d+)/i);return t?Number(t[1]):null}function pr(e,t,s,n,o,c,a){return new Promise(u=>{const f=new XMLHttpRequest;f.open("PUT",e,!0),f.setRequestHeader("Content-Type",s),f.setRequestHeader("Content-Range",`bytes ${n}-${o}/${c}`),f.upload.onprogress=h=>{h.lengthComputable&&a(h.loaded)},f.onload=()=>{let h=null;try{h=f.getResponseHeader("Range")}catch{}u({status:f.status,responseText:f.responseText||"",rangeHeader:h})},f.onerror=()=>{u({status:0,responseText:"",rangeHeader:null,networkError:!0})},f.onabort=()=>{u({status:0,responseText:"",rangeHeader:null,networkError:!0})},f.send(t)})}function fr(e,t){return new Promise(s=>{const n=new XMLHttpRequest;n.open("PUT",e,!0),n.setRequestHeader("Content-Range",`bytes */${t}`),n.onload=()=>{if(n.status===200||n.status===201)try{const o=JSON.parse(n.responseText||"{}");if(o!=null&&o.id){s({offset:t,completeFileId:o.id});return}}catch{}if(n.status===308){let o=null;try{o=n.getResponseHeader("Range")}catch{}const c=Le(o);s({offset:c!==null?c+1:0});return}s({offset:null})},n.onerror=()=>s({offset:null}),n.send()})}async function gr(e,t,s,n,o,c){const a=s.size;let u=o;for(;u<a;){const f=Math.min(u+dr,a),p=await s.slice(u,f).arrayBuffer(),S=mr(p);c==null||c({fileName:s.name,phase:"uploading",loadedBytes:u,totalBytes:a,percent:Math.min(98,Math.round(u/a*100)),mode:"relay"});let I=0,j=!1,k="",E="";for(;I<3&&!j;){I++;const B=await ee(e,{action:"UPLOAD_CHUNK",uploadUrl:t,chunkBase64:S,startByte:u,endByte:f-1,totalSize:a,mimeType:n});if(B.ok&&B.complete&&B.driveFileId){E=B.driveFileId,j=!0;break}if(B.ok&&B.status===308){const z=Le(B.range);u=z!==null?z+1:f,j=!0;break}k=B.error||`Relay chunk failed (HTTP ${B.status||"network"})`,I<3&&await new Promise(z=>setTimeout(z,800*I))}if(!j)return{ok:!1,error:k||"Failed to upload chunk via Drive Bridge relay."};if(c==null||c({fileName:s.name,phase:"uploading",loadedBytes:E?a:u,totalBytes:a,percent:E?99:Math.min(98,Math.round(u/a*100)),mode:"relay"}),E)return{ok:!0,driveFileId:E}}return{ok:!1,error:"Upload finished without receiving a Google Drive file ID."}}async function hr(e,t,s,n){if(!te(e))return{ok:!1,error:"Se requiere una URL de Google Apps Script (/exec) para subir archivos pesados directo a Google Drive."};if(!t||t.size<=0)return{ok:!1,error:"El archivo seleccionado está vacío (0 bytes)."};const o=se(t),c=t.size;n==null||n({fileName:t.name,phase:"initializing",loadedBytes:0,totalBytes:c,percent:1,mode:"direct"});const a=await ee(e,{action:"INIT_RESUMABLE_UPLOAD",projectId:s.projectId||"",folderName:s.folderName||s.address||s.customerName||s.projectId||"Project",address:s.address||"",customerName:s.customerName||"",driveFolderId:s.driveFolderId||"",folder:s.folder,fileName:t.name,mimeType:o,fileSize:c,origin:typeof window<"u"?window.location.origin:""});if(!a.ok||!a.uploadUrl){const E=a.ok&&!a.uploadUrl&&a.action!=="INIT_RESUMABLE_UPLOAD";return{ok:!1,needsScriptUpgrade:E,driveApiDisabled:!!a.driveApiDisabled,driveFolderId:a.driveFolderId,driveFolderUrl:a.driveFolderUrl,error:E?"Tu Google Apps Script sigue en versión v2. Actualízalo a v3 en ⚙️ Google Drive para subir videos y fotos pesadas directo a Drive.":a.error||"No se pudo iniciar la sesión de subida directa a Google Drive."}}const u=a.uploadUrl;let f="",h=0,p=!1;for(;h<c;){const E=Math.min(h+cr,c),B=t.slice(h,E);let z=0,F=!1,x="";for(;z<3&&!F;){z++;const H=await pr(u,B,o,h,E-1,c,L=>{const q=Math.min(c,h+L);n==null||n({fileName:t.name,phase:"uploading",loadedBytes:q,totalBytes:c,percent:Math.min(98,Math.round(q/c*100)),mode:"direct"})});if(H.status===200||H.status===201){try{const L=JSON.parse(H.responseText||"{}");if(L!=null&&L.id){f=L.id,h=c,F=!0;break}}catch{}x="Google Drive completó la subida pero no devolvió el ID del archivo.";break}if(H.status===308){const L=Le(H.rangeHeader);h=L!==null?L+1:E,F=!0;break}if(H.networkError&&h===0&&z===1){p=!0;const L=await gr(e,u,t,o,0,n);if(!L.ok||!L.driveFileId)return{ok:!1,driveFolderId:a.driveFolderId,driveFolderUrl:a.driveFolderUrl,error:L.error||"Error subiendo archivo por bloques a Google Drive."};f=L.driveFileId,h=c,F=!0;break}if(H.status>=500||H.status===429||H.networkError){await new Promise(q=>setTimeout(q,900*z));const L=await fr(u,c);if(L.completeFileId){f=L.completeFileId,h=c,F=!0;break}if(L.offset!==null&&L.offset>h){h=L.offset,F=!0;break}continue}x=`Google Drive respondió HTTP ${H.status}: ${H.responseText.slice(0,180)}`;break}if(!F)return{ok:!1,driveFolderId:a.driveFolderId,driveFolderUrl:a.driveFolderUrl,error:x||"Se interrumpió la conexión durante la subida a Google Drive. Intenta nuevamente."}}if(!f)return{ok:!1,driveFolderId:a.driveFolderId,driveFolderUrl:a.driveFolderUrl,error:"No se recibió confirmación del archivo en Google Drive."};n==null||n({fileName:t.name,phase:"finalizing",loadedBytes:c,totalBytes:c,percent:99,mode:p?"relay":"direct"});const S=await ee(e,{action:"FINALIZE_UPLOAD",driveFileId:f,mimeType:o,fileSize:c}),I=et(t),j=Oe(t),k=I?`https://drive.google.com/thumbnail?id=${f}&sz=w1600`:j?`https://drive.google.com/file/d/${f}/preview`:`https://drive.google.com/file/d/${f}/view`;return{ok:!0,driveFolderId:a.driveFolderId,driveFolderUrl:a.driveFolderUrl,driveFileId:f,driveFileUrl:S.driveFileUrl||`https://drive.google.com/file/d/${f}/view`,url:S.url||k,thumbnailUrl:S.thumbnailUrl||(I||j?`https://drive.google.com/thumbnail?id=${f}&sz=${I?"w1600":"w800"}`:void 0),previewUrl:S.previewUrl||`https://drive.google.com/file/d/${f}/preview`,downloadUrl:S.downloadUrl||`https://drive.google.com/uc?export=download&id=${f}`,name:S.name||a.fileName||t.name,mimeType:S.mimeType||o,size:S.size||Y(c),sizeBytes:S.sizeBytes||c,date:S.date||new Date().toISOString().split("T")[0]}}async function Gr(e,t,s){const n=Oe(e),o=et(e),c=/\.(heic|heif|dng|cr2|nef|arw|tiff?)$/i.test(e.name),a=te(t.driveEndpoint);if(a&&(n||e.size>=lr||c||!!(t.preserveOriginalPhotos&&o))&&t.driveEndpoint){const p=await hr(t.driveEndpoint,e,{projectId:t.projectId,folderName:t.folderName,address:t.address,customerName:t.customerName,driveFolderId:t.driveFolderId,folder:t.folder},s);if(p.ok&&p.driveFileId){let S,I;if(o||n){s==null||s({fileName:e.name,phase:"thumbnail",loadedBytes:e.size,totalBytes:e.size,percent:99,mode:"direct"});try{let k=null;if(o&&!c){const E=await tt(e,1400,.8);E.blob.size<=1.5*1024*1024&&(k=E.blob)}else n&&(k=await or(e,640));if(k){const E=await ir(t.projectId,t.folder,e.name,k);E&&(S=E.url,I=E.storagePath)}}catch{}}return s==null||s({fileName:e.name,phase:"finalizing",loadedBytes:e.size,totalBytes:e.size,percent:100,mode:"direct"}),{item:{id:`gdrive_${p.driveFileId}`,name:p.name||e.name,folder:t.folder,url:o?S||p.url||"":p.previewUrl||p.url||p.driveFileUrl||"",storagePath:I,mimeType:p.mimeType||se(e),size:p.size||Y(e.size),sizeBytes:p.sizeBytes||e.size,date:p.date||new Date().toISOString().split("T")[0],syncedToDrive:!0,driveFileId:p.driveFileId,driveFileUrl:p.driveFileUrl,thumbnailUrl:S||p.thumbnailUrl,previewUrl:p.previewUrl,downloadUrl:p.downloadUrl},driveFolderId:p.driveFolderId,driveFolderUrl:p.driveFolderUrl,usedDirectDrive:!0}}if(p.needsScriptUpgrade||p.driveApiDisabled){if(e.size>50331648)throw new Error(`"${e.name}" pesa ${Y(e.size)}. ${p.error||"Actualiza tu Google Apps Script a v3 (y activa Services -> Drive API) en ⚙️ Google Drive para subir videos y archivos mayores a 50 MB directo a Google Drive."}`);s==null||s({fileName:e.name,phase:"uploading",loadedBytes:0,totalBytes:e.size,percent:35,mode:"cloud"});const I=await De(t.projectId,t.folder,e,{skipCompression:n||c});return s==null||s({fileName:e.name,phase:"finalizing",loadedBytes:e.size,totalBytes:e.size,percent:100,mode:"cloud"}),{item:I,driveFolderId:p.driveFolderId,driveFolderUrl:p.driveFolderUrl,usedDirectDrive:!1,warning:p.error}}throw new Error(p.error||`Error subiendo "${e.name}" a Google Drive.`)}const f=50*1024*1024;if(!a&&e.size>f)throw new Error(`"${e.name}" pesa ${Y(e.size)}. Conecta tu Google Apps Script v3 en ⚙️ Google Drive para subir videos y fotos pesadas mayores a 50 MB.`);s==null||s({fileName:e.name,phase:"uploading",loadedBytes:0,totalBytes:e.size,percent:40,mode:"cloud"});const h=await De(t.projectId,t.folder,e,{skipCompression:n||c});return s==null||s({fileName:e.name,phase:"finalizing",loadedBytes:e.size,totalBytes:e.size,percent:100,mode:"cloud"}),{item:h,usedDirectDrive:!1}}async function Wr(e){return te(e)?ee(e,{action:"PING"}):{ok:!1,error:"La URL debe ser de Google Apps Script (https://script.google.com/macros/s/.../exec)."}}async function qr(e,t){return te(e)?ee(e,{action:"LIST_FILES",...t}):{ok:!1,error:"Google Apps Script URL required to read Drive files."}}async function Jr(e){return te(e)?ee(e,{action:"LIST_ALL_FOLDERS"}):{ok:!1,error:"Google Apps Script URL required to read Drive folders."}}function oe(e){return String(e||"").toLowerCase().replace(/[^a-z0-9\s]/g," ").replace(/\b(rd|road|st|street|ave|avenue|dr|drive|ln|lane|ct|court|blvd|va|virginia)\b/g," ").replace(/\s+/g," ").trim()}function Kr(e,t){if(!t.length)return null;if(e.driveFolderId){const S=t.find(I=>I.driveFolderId===e.driveFolderId);if(S)return S}const s=e.address||e.name||"",n=oe(s),o=oe(s.split(",")[0]),c=oe(e.client),a=oe(e.id),u=o?o.split(" ").filter(Boolean):[],f=u.length>=2?`${u[0]} ${u[1]}`:o;let h=null,p=0;for(const S of t){const I=oe(S.folderName);if(!I)continue;let j=0;n&&I===n?j=100:o&&o.length>=5&&(I===o||I.includes(o)||o.includes(I))?j=90:a&&a.length>=6&&I.includes(a)?j=88:f&&f.length>=5&&/^\d+/.test(f)&&I.includes(f)?j=82:c&&c.length>=4&&(I===c||I.includes(c))&&(j=75),j>p&&(p=j,h=S)}return p>=75?h:null}function Qr(e,t,s){if(!s.ok)return e;const n=new Map,o=new Map;(s.uploadedFiles||[]).forEach(a=>{a.id&&n.set(a.id,{driveFileId:a.driveFileId,driveFileUrl:a.driveFileUrl}),a.name&&o.set(a.name.toLowerCase(),{driveFileId:a.driveFileId,driveFileUrl:a.driveFileUrl})});const c=new Set(t.map(a=>a.id));return e.map(a=>{if(!c.has(a.id))return a;const u=n.get(a.id)||o.get(a.name.toLowerCase());return{...a,syncedToDrive:!0,...u?{driveFileId:u.driveFileId,driveFileUrl:u.driveFileUrl,previewUrl:a.previewUrl||`https://drive.google.com/file/d/${u.driveFileId}/preview`,downloadUrl:a.downloadUrl||`https://drive.google.com/uc?export=download&id=${u.driveFileId}`}:{}}})}function Yr(e,t){const s=["Photos & Videos","proposal","Contract & CO","Invoices"],n=new Set,o=new Set;e.forEach(u=>{u.driveFileId&&n.add(u.driveFileId),o.add(`${(u.folder||"").toLowerCase()}::${(u.name||"").trim().toLowerCase()}`)});const c=[...e];let a=0;for(const u of t){if(!u||!u.driveFileId||!u.name)continue;const f=s.includes(u.folder)?u.folder:"Photos & Videos",h=`${f.toLowerCase()}::${u.name.trim().toLowerCase()}`;if(n.has(u.driveFileId)){const p=c.findIndex(S=>S.driveFileId===u.driveFileId);p!==-1&&(c[p]={...c[p],...c[p].storagePath?{}:{url:u.url},thumbnailUrl:c[p].thumbnailUrl||u.thumbnailUrl,previewUrl:c[p].previewUrl||u.previewUrl||`https://drive.google.com/file/d/${u.driveFileId}/preview`,downloadUrl:c[p].downloadUrl||u.downloadUrl||`https://drive.google.com/uc?export=download&id=${u.driveFileId}`,driveFileUrl:u.driveFileUrl,syncedToDrive:!0});continue}if(o.has(h)){const p=c.findIndex(S=>`${(S.folder||"").toLowerCase()}::${(S.name||"").trim().toLowerCase()}`===h);p!==-1&&!c[p].driveFileId&&(c[p]={...c[p],driveFileId:u.driveFileId,driveFileUrl:u.driveFileUrl,thumbnailUrl:c[p].thumbnailUrl||u.thumbnailUrl,previewUrl:c[p].previewUrl||u.previewUrl||`https://drive.google.com/file/d/${u.driveFileId}/preview`,downloadUrl:c[p].downloadUrl||u.downloadUrl||`https://drive.google.com/uc?export=download&id=${u.driveFileId}`,syncedToDrive:!0});continue}c.push({id:u.id||`gdrive_${u.driveFileId}`,name:u.name,folder:f,url:u.url,mimeType:u.mimeType,size:u.size||"Drive File",sizeBytes:u.sizeBytes,date:u.date||new Date().toISOString().split("T")[0],syncedToDrive:!0,driveFileId:u.driveFileId,driveFileUrl:u.driveFileUrl,thumbnailUrl:u.thumbnailUrl,previewUrl:u.previewUrl||`https://drive.google.com/file/d/${u.driveFileId}/preview`,downloadUrl:u.downloadUrl||`https://drive.google.com/uc?export=download&id=${u.driveFileId}`}),n.add(u.driveFileId),o.add(h),a++}return{merged:c,addedCount:a}}const Zr=`// COASTAL VA — GOOGLE DRIVE DIRECT BRIDGE v3 (Large Videos + Heavy Photos + 2-Way Sync)
// REQUISITO (1 clic en Apps Script): panel izquierdo Services (+) -> Drive API -> Add
var ROOT_FOLDER_ID = '14Jit1twwQItuKfXmKmm7bOvQU8zAix9p';
var DEFAULT_ROOT_FOLDER_NAME = 'Coastal VA Projects';
var DEFAULT_SUBFOLDERS = ['Photos & Videos', 'proposal', 'Contract & CO', 'Invoices'];
var BRIDGE_VERSION = '3.0';

function doGet() {
  return jsonResponse({
    ok: true,
    version: BRIDGE_VERSION,
    supportsResumableUpload: true,
    service: 'Coastal VA Google Drive Bridge v3 (Direct Large Videos & Heavy Photos)',
    folderId: ROOT_FOLDER_ID
  });
}

function doPost(e) {
  try {
    var payload = JSON.parse((e && e.postData && e.postData.contents) ? e.postData.contents : '{}');
    var action = String(payload.action || 'CREATE_LEAD').toUpperCase();

    if (action === 'PING') {
      var root = getRootFolder_();
      return jsonResponse({
        ok: true,
        version: BRIDGE_VERSION,
        supportsResumableUpload: true,
        action: 'PING',
        rootFolderId: root.getId(),
        rootFolderName: root.getName(),
        rootFolderUrl: root.getUrl()
      });
    }

    if (action === 'DELETE_FILE') {
      var deleted = false;
      if (payload.driveFileId) {
        try { DriveApp.getFileById(payload.driveFileId).setTrashed(true); deleted = true; } catch (err) {}
      }
      return jsonResponse({ ok: true, version: BRIDGE_VERSION, action: 'DELETE_FILE', deleted: deleted });
    }

    if (action === 'INIT_RESUMABLE_UPLOAD') {
      var resRoot = getRootFolder_();
      var resFolderName = sanitizeName_(payload.folderName || payload.address || payload.customerName || payload.projectId || 'Project');
      var resProjectFolder = findExistingProjectFolder_(resRoot, payload) || resRoot.createFolder(resFolderName);

      var resSubMap = {};
      for (var s = 0; s < DEFAULT_SUBFOLDERS.length; s++) {
        resSubMap[DEFAULT_SUBFOLDERS[s]] = findOrCreateSubfolder_(resProjectFolder, DEFAULT_SUBFOLDERS[s]);
      }

      var targetSubName = payload.folder || 'Photos & Videos';
      var targetSubFolder = resSubMap[targetSubName] || findOrCreateSubfolder_(resProjectFolder, targetSubName);

      var safeUploadName = sanitizeName_(payload.fileName || ('media_' + Date.now()));
      var uploadMime = String(payload.mimeType || 'application/octet-stream');
      var uploadSize = Number(payload.fileSize || 0);

      var initHeaders = {
        Authorization: 'Bearer ' + ScriptApp.getOAuthToken(),
        'X-Upload-Content-Type': uploadMime
      };
      if (uploadSize > 0) {
        initHeaders['X-Upload-Content-Length'] = String(uploadSize);
      }
      if (payload.origin && /^https?:\\/\\//i.test(String(payload.origin))) {
        initHeaders['Origin'] = String(payload.origin).trim();
      }

      var initResp = UrlFetchApp.fetch(
        'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true',
        {
          method: 'post',
          contentType: 'application/json; charset=UTF-8',
          headers: initHeaders,
          payload: JSON.stringify({
            name: safeUploadName,
            parents: [targetSubFolder.getId()]
          }),
          muteHttpExceptions: true
        }
      );

      var initCode = initResp.getResponseCode();
      var initRespHeaders = initResp.getAllHeaders ? initResp.getAllHeaders() : initResp.getHeaders();
      var uploadUrl = getHeaderCaseInsensitive_(initRespHeaders, 'location');

      if (initCode >= 200 && initCode < 300 && uploadUrl) {
        return jsonResponse({
          ok: true,
          version: BRIDGE_VERSION,
          action: 'INIT_RESUMABLE_UPLOAD',
          uploadUrl: uploadUrl,
          driveFolderId: resProjectFolder.getId(),
          driveFolderUrl: resProjectFolder.getUrl(),
          folderName: resProjectFolder.getName(),
          targetFolderId: targetSubFolder.getId(),
          fileName: safeUploadName
        });
      }

      var errBody = initResp.getContentText() || ('HTTP ' + initCode);
      var apiDisabled = /accessNotConfigured|has not been used|not enabled|Drive API/i.test(errBody);
      return jsonResponse({
        ok: false,
        version: BRIDGE_VERSION,
        action: 'INIT_RESUMABLE_UPLOAD',
        driveApiDisabled: apiDisabled,
        error: apiDisabled
          ? 'Activa "Drive API" en Google Apps Script: panel izquierdo Services (+) -> Drive API -> Add, luego vuelve a hacer Deploy (New version).'
          : ('No se pudo iniciar la subida directa a Drive (HTTP ' + initCode + '): ' + errBody.slice(0, 220))
      });
    }

    if (action === 'UPLOAD_CHUNK') {
      var chunkUrl = String(payload.uploadUrl || '');
      if (chunkUrl.indexOf('https://www.googleapis.com/upload/drive/v3/files') !== 0) {
        return jsonResponse({ ok: false, action: 'UPLOAD_CHUNK', error: 'Invalid resumable upload URL.' });
      }
      var chunkBytes = Utilities.base64Decode(String(payload.chunkBase64 || ''));
      var startByte = Number(payload.startByte || 0);
      var endByte = Number(payload.endByte || 0);
      var totalSize = Number(payload.totalSize || chunkBytes.length);

      var chunkResp = UrlFetchApp.fetch(chunkUrl, {
        method: 'put',
        contentType: String(payload.mimeType || 'application/octet-stream'),
        headers: {
          'Content-Range': 'bytes ' + startByte + '-' + endByte + '/' + totalSize
        },
        payload: chunkBytes,
        muteHttpExceptions: true
      });

      var chunkCode = chunkResp.getResponseCode();
      if (chunkCode === 200 || chunkCode === 201) {
        var doneObj = {};
        try { doneObj = JSON.parse(chunkResp.getContentText() || '{}'); } catch (pe) {}
        return jsonResponse({
          ok: true,
          version: BRIDGE_VERSION,
          action: 'UPLOAD_CHUNK',
          status: chunkCode,
          complete: true,
          driveFileId: doneObj.id || ''
        });
      }
      if (chunkCode === 308) {
        var chunkRespHeaders = chunkResp.getAllHeaders ? chunkResp.getAllHeaders() : chunkResp.getHeaders();
        return jsonResponse({
          ok: true,
          version: BRIDGE_VERSION,
          action: 'UPLOAD_CHUNK',
          status: 308,
          complete: false,
          range: getHeaderCaseInsensitive_(chunkRespHeaders, 'range') || ''
        });
      }
      return jsonResponse({
        ok: false,
        version: BRIDGE_VERSION,
        action: 'UPLOAD_CHUNK',
        status: chunkCode,
        error: 'Chunk upload HTTP ' + chunkCode + ': ' + (chunkResp.getContentText() || '').slice(0, 200)
      });
    }

    if (action === 'FINALIZE_UPLOAD') {
      var finId = String(payload.driveFileId || '').trim();
      if (!finId) {
        return jsonResponse({ ok: false, action: 'FINALIZE_UPLOAD', error: 'Missing driveFileId.' });
      }
      var finFile = DriveApp.getFileById(finId);
      try {
        var curAccess = finFile.getSharingAccess();
        if (curAccess !== DriveApp.Access.ANYONE_WITH_LINK && curAccess !== DriveApp.Access.ANYONE) {
          finFile.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
        }
      } catch (shareErr) {}

      var finMime = finFile.getMimeType() || String(payload.mimeType || '');
      var finName = finFile.getName();
      var finIsImg = isImageNameOrMime_(finName, finMime);
      var finIsVid = isVideoNameOrMime_(finName, finMime);
      var finSizeBytes = finFile.getSize() || Number(payload.fileSize || 0);
      var finUpdated = finFile.getLastUpdated ? finFile.getLastUpdated() : new Date();
      var finDateStr = Utilities.formatDate(finUpdated, Session.getScriptTimeZone() || 'UTC', 'yyyy-MM-dd');

      return jsonResponse({
        ok: true,
        version: BRIDGE_VERSION,
        action: 'FINALIZE_UPLOAD',
        driveFileId: finId,
        name: finName,
        mimeType: finMime,
        sizeBytes: finSizeBytes,
        size: formatBytes_(finSizeBytes),
        date: finDateStr,
        url: finIsImg
          ? ('https://drive.google.com/thumbnail?id=' + finId + '&sz=w1600')
          : (finIsVid ? ('https://drive.google.com/file/d/' + finId + '/preview') : finFile.getUrl()),
        thumbnailUrl: (finIsImg || finIsVid)
          ? ('https://drive.google.com/thumbnail?id=' + finId + '&sz=' + (finIsImg ? 'w1600' : 'w800'))
          : '',
        previewUrl: 'https://drive.google.com/file/d/' + finId + '/preview',
        driveFileUrl: finFile.getUrl(),
        downloadUrl: 'https://drive.google.com/uc?export=download&id=' + finId
      });
    }

    if (action === 'LIST_ALL_FOLDERS') {
      var rootIndex = getRootFolder_();
      var folderList = [];
      var itAll = rootIndex.getFolders();
      while (itAll.hasNext() && folderList.length < 500) {
        var fld = itAll.next();
        if (fld.isTrashed()) continue;
        folderList.push({ driveFolderId: fld.getId(), folderName: fld.getName(), driveFolderUrl: fld.getUrl() });
      }
      return jsonResponse({ ok: true, version: BRIDGE_VERSION, action: 'LIST_ALL_FOLDERS', rootFolderName: rootIndex.getName(), folderCount: folderList.length, folders: folderList });
    }

    if (action === 'LIST_FILES') {
      var rootForList = getRootFolder_();
      var foundFolder = findExistingProjectFolder_(rootForList, payload);
      if (!foundFolder) {
        return jsonResponse({ ok: true, version: BRIDGE_VERSION, action: 'LIST_FILES', found: false, files: [], message: 'No matching folder found in Google Drive.' });
      }
      var collected = [];
      collectFolderFilesRecursive_(foundFolder, '', 0, collected, 200);
      return jsonResponse({
        ok: true,
        version: BRIDGE_VERSION,
        action: 'LIST_FILES',
        found: true,
        driveFolderId: foundFolder.getId(),
        driveFolderUrl: foundFolder.getUrl(),
        folderName: foundFolder.getName(),
        fileCount: collected.length,
        files: collected
      });
    }

    var rootFolder = getRootFolder_();
    var folderName = sanitizeName_(payload.folderName || payload.address || payload.customerName || payload.projectId || 'Project');
    var projectFolder = findExistingProjectFolder_(rootFolder, payload) || rootFolder.createFolder(folderName);

    var subfolderMap = {};
    for (var i = 0; i < DEFAULT_SUBFOLDERS.length; i++) {
      subfolderMap[DEFAULT_SUBFOLDERS[i]] = findOrCreateSubfolder_(projectFolder, DEFAULT_SUBFOLDERS[i]);
    }

    var photos = Array.isArray(payload.photos) ? payload.photos : [];
    var uploadedFiles = [];
    for (var p = 0; p < photos.length; p++) {
      var item = photos[p];
      if (!item || !item.url || item.url === '#') continue;
      try {
        var targetName = item.folder || payload.folder || 'Photos & Videos';
        var targetFolder = subfolderMap[targetName] || findOrCreateSubfolder_(projectFolder, targetName);
        var resp = UrlFetchApp.fetch(item.url, { muteHttpExceptions: true, followRedirects: true });
        if (resp.getResponseCode() >= 200 && resp.getResponseCode() < 300) {
          var blob = resp.getBlob();
          var safeFile = sanitizeName_(item.name || ('photo_' + (p + 1) + '.jpg'));
          blob.setName(safeFile);
          var created = targetFolder.createFile(blob);
          try { created.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (se) {}
          uploadedFiles.push({ id: item.id || '', name: safeFile, folder: targetName, driveFileId: created.getId(), driveFileUrl: created.getUrl() });
        }
      } catch (err) {}
    }

    return jsonResponse({
      ok: true,
      version: BRIDGE_VERSION,
      action: action,
      driveFolderId: projectFolder.getId(),
      driveFolderUrl: projectFolder.getUrl(),
      folderName: projectFolder.getName(),
      uploadedCount: uploadedFiles.length,
      uploadedFiles: uploadedFiles
    });
  } catch (err) {
    return jsonResponse({ ok: false, version: BRIDGE_VERSION, error: String(err && err.message ? err.message : err) });
  }
}

function getHeaderCaseInsensitive_(headersObj, targetName) {
  if (!headersObj) return '';
  var lower = String(targetName || '').toLowerCase();
  for (var k in headersObj) {
    if (Object.prototype.hasOwnProperty.call(headersObj, k) && String(k).toLowerCase() === lower) {
      var val = headersObj[k];
      return Array.isArray(val) ? String(val[0] || '') : String(val || '');
    }
  }
  return '';
}

function isImageNameOrMime_(fileName, mime) {
  var m = String(mime || '').toLowerCase();
  return m.indexOf('image/') === 0 || /\\.(jpe?g|png|webp|gif|bmp|heic|heif|avif|tiff?|dng|cr2|nef|arw)$/i.test(String(fileName || ''));
}

function isVideoNameOrMime_(fileName, mime) {
  var m = String(mime || '').toLowerCase();
  return m.indexOf('video/') === 0 || /\\.(mp4|mov|m4v|webm|avi|mkv|3gp|3g2|wmv|flv|mpeg|mpg|mts|m2ts|ogv)$/i.test(String(fileName || ''));
}

function getRootFolder_() {
  if (ROOT_FOLDER_ID && ROOT_FOLDER_ID.trim() !== '') {
    try { return DriveApp.getFolderById(ROOT_FOLDER_ID.trim()); }
    catch (e) { throw new Error('No se pudo abrir la carpeta ' + ROOT_FOLDER_ID + ' con ' + Session.getEffectiveUser().getEmail()); }
  }
  var it = DriveApp.getFoldersByName(DEFAULT_ROOT_FOLDER_NAME);
  return it.hasNext() ? it.next() : DriveApp.createFolder(DEFAULT_ROOT_FOLDER_NAME);
}

function findExistingProjectFolder_(rootFolder, payload) {
  if (payload && payload.driveFolderId) {
    try { var f = DriveApp.getFolderById(String(payload.driveFolderId).trim()); if (f && !f.isTrashed()) return f; } catch (e) {}
  }
  var raw = [payload && payload.folderName, payload && payload.address, payload && payload.customerName, payload && payload.projectId];
  for (var c = 0; c < raw.length; c++) {
    var cand = raw[c] ? String(raw[c]).trim() : '';
    if (!cand) continue;
    var exact = rootFolder.getFoldersByName(cand);
    if (exact.hasNext()) return exact.next();
  }
  var normAddress = normalizeMatch_(payload && payload.address);
  var normStreet = normalizeMatch_(payload && payload.address ? String(payload.address).split(',')[0] : '');
  var normFolder = normalizeMatch_(payload && payload.folderName);
  var normClient = normalizeMatch_(payload && payload.customerName);
  var normProjectId = normalizeMatch_(payload && payload.projectId);
  var tokens = normStreet ? normStreet.split(' ').filter(function (t) { return t.length > 0; }) : [];
  var streetKey = tokens.length >= 2 ? (tokens[0] + ' ' + tokens[1]) : normStreet;

  var bestFolder = null, bestScore = 0;
  var folders = rootFolder.getFolders();
  while (folders.hasNext()) {
    var fl = folders.next();
    if (fl.isTrashed()) continue;
    var fn = normalizeMatch_(fl.getName());
    if (!fn) continue;
    var score = 0;
    if (normFolder && fn === normFolder) score = 100;
    else if (normAddress && fn === normAddress) score = 98;
    else if (normStreet && normStreet.length >= 5 && (fn === normStreet || fn.indexOf(normStreet) !== -1 || normStreet.indexOf(fn) !== -1)) score = 90;
    else if (normProjectId && normProjectId.length >= 6 && fn.indexOf(normProjectId) !== -1) score = 88;
    else if (streetKey && streetKey.length >= 5 && /^\\d+/.test(streetKey) && fn.indexOf(streetKey) !== -1) score = 82;
    else if (normClient && normClient.length >= 4 && (fn === normClient || fn.indexOf(normClient) !== -1)) score = 75;
    if (score > bestScore) { bestScore = score; bestFolder = fl; }
  }
  return bestScore >= 75 ? bestFolder : null;
}

function collectFolderFilesRecursive_(folder, subPath, depth, outList, maxFiles) {
  if (outList.length >= maxFiles || depth > 2) return;
  var files = folder.getFiles();
  while (files.hasNext() && outList.length < maxFiles) {
    var file = files.next();
    if (file.isTrashed()) continue;
    var mime = file.getMimeType() || '';
    if (mime === 'application/vnd.google-apps.shortcut') continue;
    var fileId = file.getId(), fileName = file.getName();
    var isImg = isImageNameOrMime_(fileName, mime);
    var isVid = isVideoNameOrMime_(fileName, mime);
    try {
      var acc = file.getSharingAccess();
      if (acc !== DriveApp.Access.ANYONE_WITH_LINK && acc !== DriveApp.Access.ANYONE) {
        file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      }
    } catch (se) {}
    var appFolder = mapSubfolderToAppFolder_(subPath, fileName, mime, isImg, isVid);
    var sizeBytes = file.getSize() || 0;
    var updated = file.getLastUpdated ? file.getLastUpdated() : new Date();
    var dateStr = Utilities.formatDate(updated, Session.getScriptTimeZone() || 'UTC', 'yyyy-MM-dd');
    outList.push({
      id: 'gdrive_' + fileId,
      driveFileId: fileId,
      name: fileName,
      folder: appFolder,
      driveSubfolder: subPath || '',
      mimeType: mime,
      sizeBytes: sizeBytes,
      size: formatBytes_(sizeBytes),
      date: dateStr,
      url: isImg
        ? ('https://drive.google.com/thumbnail?id=' + fileId + '&sz=w1600')
        : (isVid ? ('https://drive.google.com/file/d/' + fileId + '/preview') : file.getUrl()),
      thumbnailUrl: (isImg || isVid)
        ? ('https://drive.google.com/thumbnail?id=' + fileId + '&sz=' + (isImg ? 'w1600' : 'w800'))
        : '',
      previewUrl: 'https://drive.google.com/file/d/' + fileId + '/preview',
      driveFileUrl: file.getUrl(),
      downloadUrl: 'https://drive.google.com/uc?export=download&id=' + fileId,
      syncedToDrive: true
    });
  }
  var subs = folder.getFolders();
  while (subs.hasNext() && outList.length < maxFiles) {
    var sub = subs.next();
    if (sub.isTrashed()) continue;
    collectFolderFilesRecursive_(sub, subPath ? (subPath + '/' + sub.getName()) : sub.getName(), depth + 1, outList, maxFiles);
  }
}

function mapSubfolderToAppFolder_(subPath, fileName, mime, isImg, isVid) {
  var sp = String(subPath || '').toLowerCase(), fn = String(fileName || '').toLowerCase();
  if (sp.indexOf('invoice') !== -1 || sp.indexOf('bill') !== -1 || sp.indexOf('receipt') !== -1) return 'Invoices';
  if (sp.indexOf('contract') !== -1 || sp.indexOf('change') !== -1) return 'Contract & CO';
  if (sp.indexOf('proposal') !== -1 || sp.indexOf('quote') !== -1 || sp.indexOf('estimate') !== -1) return 'proposal';
  if (sp.indexOf('photo') !== -1 || sp.indexOf('video') !== -1 || sp.indexOf('pic') !== -1 || sp.indexOf('media') !== -1 || sp.indexOf('site') !== -1) return 'Photos & Videos';
  if (isImg || isVid || (mime && mime.indexOf('video/') === 0)) return 'Photos & Videos';
  if (fn.indexOf('invoice') !== -1) return 'Invoices';
  if (fn.indexOf('contract') !== -1) return 'Contract & CO';
  return 'proposal';
}

function formatBytes_(b) {
  if (!b || b <= 0) return 'Drive File';
  if (b < 1048576) return Math.max(1, Math.round(b / 1024)) + ' KB';
  if (b >= 1073741824) return (b / 1073741824).toFixed(2) + ' GB';
  return (b / 1048576).toFixed(2) + ' MB';
}

function normalizeMatch_(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9\\s]/g, ' ').replace(/\\b(rd|road|st|street|ave|avenue|dr|drive|ln|lane|ct|court|blvd|va|virginia)\\b/g, ' ').replace(/\\s+/g, ' ').trim();
}

function findOrCreateSubfolder_(parent, name) {
  var it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}

function sanitizeName_(s) {
  return String(s || 'file').replace(/[\\\\/:*?"<>|]/g, '-').replace(/\\s+/g, ' ').trim().slice(0, 120) || 'file';
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}`,vr=_.lazy(()=>W(()=>import("./Dashboard-DYDzM736.js"),__vite__mapDeps([0,1,2]))),wr=_.lazy(()=>W(()=>import("./ProjectSearch-lq3Zgobd.js"),__vite__mapDeps([3,1,4,2]))),yr=_.lazy(()=>W(()=>import("./NewContract-DWfx_SOU.js"),__vite__mapDeps([5,1,2]))),xr=_.lazy(()=>W(()=>import("./PaymentsMade-tjoAm1jb.js"),__vite__mapDeps([6,1,4,2]))),br=_.lazy(()=>W(()=>import("./QuoteGenerator-B9gPWZoT.js"),__vite__mapDeps([7,1,4,8,2,9]))),Ir=_.lazy(()=>W(()=>import("./UserManagement-DdOqSXhL.js"),__vite__mapDeps([10,1,2,4,9]))),Sr=_.lazy(()=>W(()=>import("./InvoiceView-DM6WUAkr.js"),__vite__mapDeps([11,1,4,2,9]))),_r=_.lazy(()=>W(()=>import("./PaymentForm-BqRXLMmc.js"),__vite__mapDeps([12,1,2]))),Fr=_.lazy(()=>W(()=>import("./Schedule-DpTiKQai.js").then(e=>e.S),__vite__mapDeps([13,4,1,8,2]))),Nr=_.lazy(()=>W(()=>import("./CompletedProjects-C07P8GHT.js"),__vite__mapDeps([14,1,4,2]))),jr=_.lazy(()=>W(()=>import("./ActiveProjects-DC_e70rZ.js"),__vite__mapDeps([15,1,4,2]))),Er=_.lazy(()=>W(()=>import("./PendingProjects-DbyjGy47.js"),__vite__mapDeps([16,1,4,2]))),Re="cva_app_snapshot_v1",Ar=e=>{var t,s;if(!e||e.length<4e3)return e;try{const n=JSON.parse(e);if(n&&typeof n=="object"){const o={...n};return typeof o.fenceSketchImage=="string"&&o.fenceSketchImage.length>2e3&&delete o.fenceSketchImage,(s=(t=o.fenceSketch)==null?void 0:t.backgroundImage)!=null&&s.dataUrl&&(o.fenceSketch={...o.fenceSketch,backgroundImage:null}),JSON.stringify(o)}}catch{}return e},Ur=()=>{try{const e=localStorage.getItem(Re);if(!e)return{};const t=JSON.parse(e);if(t&&typeof t=="object")return t}catch{}return{}},Cr=e=>{try{const t={...e,projects:e.projects.map(s=>({...s,pm_data:Ar(s.pm_data)}))};localStorage.setItem(Re,JSON.stringify(t))}catch{}},Ke=["Home","Invoices","Payments Made","Active Projects","Sign Contracts","Completed Projects","New Contract","Project Search"],Ue=e=>{const t=["id","name","client","totalAmount","balance","paidAmount","totalExpenses","profit","startDate","status","estimatedEndDate","pipelineStage","pm_data"],s={};for(const n of t)e[n]!==void 0&&(s[n]=e[n]);return s},Dr=e=>{const t=["id","projectId","projectName","invoiceNumber","amount","date","status","description"],s={};for(const n of t)e[n]!==void 0&&(s[n]=e[n]);return s},Qe=e=>{const t=["id","projectId","projectName","invoiceId","amount","date","method","reference"],s={};for(const n of t)e[n]!==void 0&&(s[n]=e[n]);return s},kr=e=>{const t=["id","projectId","category","note","amount","date"],s={};for(const n of t)e[n]!==void 0&&(s[n]=e[n]);return s},Or=e=>{const t=["id","username","password","name","role","createdAt"],s={};for(const n of t)e[n]!==void 0&&(s[n]=e[n]);return s},Lr=e=>{const t=["id","crewId","projectId","date","activity","workers","status"],s={};for(const n of t)e[n]!==void 0&&(s[n]=e[n]);return s},Rr=()=>{const[e,t]=_.useState(()=>{try{return localStorage.getItem("cva_active_division")||"marine"}catch{return"marine"}}),[s,n]=_.useState(()=>{try{const r=localStorage.getItem("cva_user_permissions_map");return r?JSON.parse(r):{}}catch{return{}}}),[o,c]=_.useState(()=>{try{const r=localStorage.getItem("cva_logged_user");return r?JSON.parse(r):null}catch{return null}}),[a,u]=_.useState(()=>{try{return!!localStorage.getItem("cva_logged_user")}catch{return!1}}),f=Ae(o,s),h=(r,d=f)=>!(!d.allowedViews.includes(r)||r==="Quotes"&&!d.canCreateQuotes||Ke.includes(r)&&!d.canViewFinancials),p=r=>{const d=["Home","Schedule","Quotes","Active Projects","Sign Contracts","Completed Projects","Invoices","Payments Made","Project Search","User Management"];for(const m of d)if(h(m,r))return m;return"Schedule"},S=r=>{r!=="all"&&!f.allowedDivisions.includes(r)||(t(r),localStorage.setItem("cva_active_division",r))},[I,j]=_.useState(()=>{try{const r=localStorage.getItem("cva_logged_user"),d=localStorage.getItem("cva_user_permissions_map"),m=d?JSON.parse(d):{};if(r){const g=JSON.parse(r),l=Ae(g,m),v=localStorage.getItem("cva_active_view");return v&&l.allowedViews.includes(v)&&!(v==="Quotes"&&!l.canCreateQuotes)&&!(Ke.includes(v)&&!l.canViewFinancials)?v:l.allowedViews.includes("Home")&&l.canViewFinancials?"Home":l.allowedViews[0]||"Schedule"}return localStorage.getItem("cva_active_view")||"Home"}catch{return"Home"}}),[k,E]=_.useState({username:"",password:""}),[B,z]=_.useState(!1);_.useEffect(()=>{if(!(!a||!o)){if(!h(I,f)){const r=p(f);j(r),localStorage.setItem("cva_active_view",r)}if(e!=="all"&&!f.allowedDivisions.includes(e)){const r=f.allowedDivisions[0]||"marine";t(r),localStorage.setItem("cva_active_division",r)}}},[a,o,s,I,e]);const[F,x]=_.useState(!1),[H,L]=_.useState(!1),[q,M]=_.useState(!1),[Tr,rt]=_.useState(null),Te=async()=>{L(!0);try{try{localStorage.removeItem(Re)}catch{}if("caches"in window){const d=await caches.keys();await Promise.all(d.map(m=>caches.delete(m)))}const r=new URL(window.location.href);r.searchParams.set("_refresh",String(Date.now())),window.location.replace(r.toString())}catch(r){console.error("Local update error:",r),window.location.reload()}},at=async(r,d,m)=>{x(!0);try{const g=(r.username||r.id).toLowerCase().trim(),l={...s,[g]:m};n(l),localStorage.setItem("cva_user_permissions_map",JSON.stringify(l));const{error:v}=await y.from("cva_settings").upsert({key:"user_permissions_map",value:JSON.stringify(l)});if(v)throw v;if(r.role!==d&&r.id&&r.id!=="admin"){const{error:b}=await y.from("cva_users").update({role:d}).eq("id",r.id);if(b)throw b}await D(!1),alert(`Permisos actualizados para ${r.name} (@${r.username}).`)}catch(g){alert("Error actualizando permisos: "+((g==null?void 0:g.message)||"Unknown error"))}finally{x(!1)}},[ot,ge]=_.useState(null),[it,he]=_.useState(null),[ve,Z]=_.useState(null),J=_.useRef(null);J.current===null&&(J.current=Ur());const[G,Pe]=_.useState(()=>{var r;return((r=J.current)==null?void 0:r.projects)||[]}),[Be,nt]=_.useState(()=>{var r;return((r=J.current)==null?void 0:r.payments)||[]}),[we,st]=_.useState(()=>{var r;return((r=J.current)==null?void 0:r.invoices)||[]}),[ye,lt]=_.useState(()=>{var r;return((r=J.current)==null?void 0:r.users)||[]}),[ze,ct]=_.useState(()=>{var r;return((r=J.current)==null?void 0:r.crews)||[]}),[Me,dt]=_.useState(()=>{var r;return((r=J.current)==null?void 0:r.assignments)||[]}),[ut,Ve]=_.useState(()=>localStorage.getItem("zapier_webhook_url")||sr),le=_.useRef(!1),$e=_.useRef(0),re=_.useRef(null),mt=async r=>{Ve(r),localStorage.setItem("zapier_webhook_url",r);try{await y.from("cva_settings").upsert({key:"zapier_webhook_url",value:r})}catch(d){console.error("Error saving webhook to Supabase settings:",d)}},D=async(r=!1)=>{if(le.current)return;le.current=!0,r||x(!0),M(!1);const d=setTimeout(()=>{r||x(!1)},18e3);try{const[m,g,l,v,b,w,V,A]=await Promise.allSettled([y.from("cva_projects").select("*"),y.from("cva_payments").select("*"),y.from("cva_invoices").select("*"),y.from("cva_users").select("*"),y.from("cva_expenses").select("*"),y.from("cva_crews").select("*"),y.from("cva_assignments").select("*"),y.from("cva_settings").select("key,value").in("key",["zapier_webhook_url","user_permissions_map"])]),U=C=>{var N;return C.status==="fulfilled"&&!((N=C.value)!=null&&N.error)?C.value.data:null},T=U(m),$=U(g),O=U(l),R=U(v),K=U(b),Q=U(w),_e=U(V),Fe=U(A),jt=K||[];let me=G,Ne=Be,je=we,Ge=ye,We=ze,qe=Me;if(T){const C=new Map;for(const N of jt){const P=C.get(N.projectId);P?P.push(N):C.set(N.projectId,[N])}me=T.map(N=>{const P=C.get(N.id)||[],ae=P.reduce((pe,Et)=>pe+parseFloat(Et.amount||0),0);return{...N,totalAmount:parseFloat(N.totalAmount),balance:parseFloat(N.balance),paidAmount:parseFloat(N.paidAmount),totalExpenses:ae,profit:parseFloat(N.totalAmount)-ae,expensesList:P,division:Ee(N)}}),Pe(me)}if($&&(Ne=$.map(C=>({...C,amount:parseFloat(C.amount||0)})),nt(Ne)),O){const C=new Map;me.forEach(N=>C.set(N.id,N.division||Ee(N))),je=O.map(N=>{var P;return{...N,amount:parseFloat(N.amount||0),division:C.get(N.projectId)||((P=N.invoiceNumber)!=null&&P.toUpperCase().startsWith("CVF")?"fencing":"marine")}}),st(je)}if(R&&(Ge=R,lt(R),R.length>0&&c(C=>{if(!C||C.username.toLowerCase()==="admin")return C;const N=R.find(P=>{var ae,pe;return P.id===C.id||((ae=P.username)==null?void 0:ae.toLowerCase())===((pe=C.username)==null?void 0:pe.toLowerCase())});if(N&&(N.role!==C.role||N.name!==C.name)){const P={...C,role:N.role,name:N.name};return localStorage.setItem("cva_logged_user",JSON.stringify(P)),P}return C})),Q&&(We=Q,ct(Q)),_e&&(qe=_e,dt(_e)),Fe){const C=Fe.find(P=>P.key==="zapier_webhook_url");C&&C.value&&(Ve(C.value),localStorage.setItem("zapier_webhook_url",C.value));const N=Fe.find(P=>P.key==="user_permissions_map");if(N&&N.value)try{const P=JSON.parse(N.value);n(P),localStorage.setItem("cva_user_permissions_map",JSON.stringify(P))}catch{}}!T&&!$&&!O?r||M(!0):(Cr({projects:me,payments:Ne,invoices:je,users:Ge,crews:We,assignments:qe,savedAt:Date.now()}),$e.current=Date.now(),rt(new Date))}catch(m){console.error("Error connecting to Supabase:",m),r||M(!0)}finally{clearTimeout(d),le.current=!1,r||x(!1)}};_.useEffect(()=>{D(G.length>0);const r=()=>{re.current&&clearTimeout(re.current),re.current=setTimeout(()=>{document.visibilityState==="visible"&&D(!0)},2500)},d=setInterval(()=>{document.visibilityState==="visible"&&!le.current&&D(!0)},12e4),m=()=>{document.visibilityState==="visible"&&Date.now()-$e.current>6e4&&D(!0)};document.addEventListener("visibilitychange",m);const g=y.channel("db-live-updates").on("postgres_changes",{event:"*",schema:"public",table:"cva_projects"},r).on("postgres_changes",{event:"*",schema:"public",table:"cva_payments"},r).on("postgres_changes",{event:"*",schema:"public",table:"cva_invoices"},r).on("postgres_changes",{event:"*",schema:"public",table:"cva_assignments"},r).on("postgres_changes",{event:"*",schema:"public",table:"cva_users"},r).subscribe();return()=>{clearInterval(d),re.current&&clearTimeout(re.current),document.removeEventListener("visibilitychange",m),y.removeChannel(g)}},[]);const pt=r=>{r.preventDefault();const d=ye.find(m=>m.username.toLowerCase()===k.username.toLowerCase()&&m.password===k.password);if(d||k.username.toLowerCase()==="admin"&&k.password==="1234"){const m=d||{id:"admin",username:"admin",name:"Local Administrator",role:"Admin",createdAt:new Date().toISOString()};c(m),u(!0),localStorage.setItem("cva_logged_user",JSON.stringify(m));const g=Ae(m,s),l=p(g);if(j(l),localStorage.setItem("cva_active_view",l),e!=="all"&&!g.allowedDivisions.includes(e)){const v=g.allowedDivisions[0]||"marine";t(v),localStorage.setItem("cva_active_division",v)}}else alert("Access Denied. Invalid credentials.")},ft=async(r,d)=>{x(!0);const m=G.find(g=>g.id===r.projectId);if(m)try{const g=[];if(r.amount>0&&g.push(Qe({...r,id:Math.random().toString(36).substring(2,9),projectName:m.name})),d&&d.amount>0&&g.push(Qe({projectId:r.projectId,invoiceId:r.invoiceId,amount:d.amount,date:d.date,method:"Discount",reference:"Descuento aplicado al pago",id:Math.random().toString(36).substring(2,9),projectName:m.name})),g.length>0){const{error:A}=await y.from("cva_payments").insert(g);if(A)throw A}const l=r.amount+(d?d.amount:0),v=m.paidAmount+l,b=m.totalAmount-v,w=b<=0?"Finished":m.status,{error:V}=await y.from("cva_projects").update({paidAmount:v,balance:b,status:w}).eq("id",m.id);if(V)throw V;if(r.invoiceId&&r.amount>0){const{error:A}=await y.from("cva_invoices").update({status:"Paid"}).eq("id",r.invoiceId);if(A)throw A}await D(),Z(null),j("Payments Made")}catch(g){alert("Error saving payment: "+g.message),M(!0),x(!1)}},xe=async r=>{const{data:d,error:m}=await y.from("cva_expenses").select("*").eq("projectId",r);if(m)throw m;const g=d||[],v=g.filter(O=>O.category==="Staff Hour").reduce((O,R)=>O+parseFloat(R.amount||0),0),b=Math.round(v*.1*100)/100,w=g.filter(O=>O.category==="Insurance");if(b>0)if(w.length===0){const O={id:Math.random().toString(36).substring(2,9),projectId:r,category:"Insurance",amount:b,note:"Auto 10% Staff Hours Insurance",date:new Date().toISOString().split("T")[0]},{error:R}=await y.from("cva_expenses").insert([O]);if(R)throw R}else{const O=w[0],{error:R}=await y.from("cva_expenses").update({amount:b,note:O.note||"Auto 10% Staff Hours Insurance"}).eq("id",O.id);if(R)throw R;if(w.length>1){const K=w.slice(1).map(Q=>Q.id);await y.from("cva_expenses").delete().in("id",K)}}else if(w.length>0){const O=w.map(R=>R.id);await y.from("cva_expenses").delete().in("id",O)}const{data:V}=await y.from("cva_expenses").select("amount").eq("projectId",r),A=(V||[]).reduce((O,R)=>O+parseFloat(R.amount||0),0),{data:U}=await y.from("cva_projects").select("totalAmount").eq("id",r).single(),$=(U?parseFloat(U.totalAmount||0):0)-A;await y.from("cva_projects").update({totalExpenses:A,profit:$}).eq("id",r)},be=async(r,d)=>{if(x(!0),!G.find(l=>l.id===r))return;const g=kr({id:Math.random().toString(36).substring(2,9),projectId:r,date:new Date().toISOString().split("T")[0],...d});try{const{error:l}=await y.from("cva_expenses").insert([g]);if(l)throw l;await xe(r),await D()}catch(l){alert("Error saving expense: "+l.message),M(!0),x(!1)}},ce=async(r,d,m)=>{x(!0);try{const{error:g}=await y.from("cva_expenses").update({category:m.category,amount:m.amount,note:m.note,...m.date?{date:m.date}:{}}).eq("id",d);if(g)throw g;await xe(r),await D()}catch(g){alert("Error updating expense: "+g.message),M(!0),x(!1)}},de=async(r,d)=>{if(window.confirm("Are you sure you want to delete this expense?")){x(!0);try{const{error:m}=await y.from("cva_expenses").delete().eq("id",d);if(m)throw m;await xe(r),await D()}catch(m){alert("Error deleting expense: "+m.message),M(!0),x(!1)}}},gt=async r=>{x(!0);try{const{error:d}=await y.from("cva_projects").update({status:"In Progress",pipelineStage:"IN PROGRESS"}).eq("id",r);if(d)throw d;await D()}catch(d){alert("Error moving project to Active: "+d.message),M(!0),x(!1)}},ht=async r=>{x(!0);try{const{error:d}=await y.from("cva_projects").update({status:"Signed",pipelineStage:"APPROVED"}).eq("id",r);if(d)throw d;await D()}catch(d){alert("Error moving project to Signed: "+d.message),M(!0),x(!1)}},vt=async r=>{if(window.confirm("Are you sure you want to mark this project as Completed?")){x(!0);try{const{error:d}=await y.from("cva_projects").update({status:"Finished",pipelineStage:"PAID / CLOSED"}).eq("id",r);if(d)throw d;await D()}catch(d){alert("Error completing project: "+d.message),M(!0),x(!1)}}},Ie=async(r,d)=>{x(!0);const m=G.find(g=>g.id===r);if(m)try{const g=m.totalAmount+d,l=g-m.paidAmount,v=g-m.totalExpenses,{error:b}=await y.from("cva_projects").update({totalAmount:g,balance:l,profit:v}).eq("id",r);if(b)throw b;await D()}catch(g){alert("Error updating Change Order: "+g.message),M(!0),x(!1)}},wt=async r=>{x(!0);const d=Dr({...r,id:Math.random().toString(36).substring(2,9)});try{const{error:m}=await y.from("cva_invoices").insert([d]);if(m)throw m;return await D(),!0}catch(m){return console.error("Critical Error creating invoice:",m),alert("Error creating invoice: "+(m.message||JSON.stringify(m))),M(!0),x(!1),!1}},He=async r=>{const d=we.find(g=>g.id===r),m=d?`Are you sure you want to delete invoice ${d.invoiceNumber} ($${d.amount.toLocaleString()}) for "${d.projectName}"?`:"Are you sure you want to permanently delete this invoice?";if(window.confirm(m)){x(!0);try{await y.from("cva_payments").update({invoiceId:null}).eq("invoiceId",r);const{error:g}=await y.from("cva_invoices").delete().eq("id",r);if(g)throw g;await D()}catch(g){console.error("Error deleting invoice:",g),alert("Error deleting invoice: "+(g.message||JSON.stringify(g))),M(!0)}finally{x(!1)}}},yt=async r=>{x(!0);const d=r.division||(e==="fencing"?"fencing":"marine"),m=Ue({...r,id:Math.random().toString(36).substring(2,9),balance:r.totalAmount,paidAmount:0,totalExpenses:0,profit:r.totalAmount,pipelineStage:"NEW LEAD",pm_data:JSON.stringify({division:d})});try{const{error:g}=await y.from("cva_projects").insert([m]);if(g)throw g;await D(),j("Project Search")}catch(g){alert("Error saving contract: "+g.message),M(!0),x(!1)}},xt=async r=>{x(!0);try{const d=r.division||(e==="fencing"?"fencing":"marine"),m=new Date().getFullYear(),g=d==="fencing"?`FENCE-${m}-`:`PROJECT-${m}-`,l=new Set(G.map(U=>U.id));let v=r.id||"";const b=(U=0)=>{const T=new RegExp(`${g}(\\d{4})`);let $=0;l.forEach(R=>{const K=R.match(T);if(K){const Q=parseInt(K[1],10);Q>$&&($=Q)}});const O=`${g}${String($+1+U).padStart(4,"0")}`;return l.has(O)?`${g}${String($+1+U).padStart(4,"0")}-${Math.random().toString(36).substring(2,5).toUpperCase()}`:O};(!v||l.has(v))&&(v=b(0));const w=typeof r.pm_data=="string"?JSON.parse(r.pm_data||"{}"):r.pm_data||{},V=async U=>{const T=Ue({...r,id:U,pm_data:JSON.stringify({...w,division:d})}),{error:$}=await y.from("cva_projects").insert([T]);return $};let A=null;for(let U=0;U<6;U++){const T=await V(v);if(!T){A=null;break}if(T.code==="23505"||T.message&&(T.message.toLowerCase().includes("duplicate key")||T.message.toLowerCase().includes("cva_projects_pkey"))){l.add(v),v=U<3?b(U+1):`${g}${Date.now().toString().slice(-5)}-${Math.random().toString(36).substring(2,5).toUpperCase()}`,A=T;continue}A=T;break}if(A)throw A;return await D(),v}catch(d){throw alert("Error creating lead/project: "+((d==null?void 0:d.message)||"Unknown error")),M(!0),x(!1),d}},Se=async(r,d,m,g={})=>{x(!0);try{const l=Ue({pipelineStage:d,pm_data:m,...g});let v=null;for(let b=1;b<=3;b++)try{const{error:w}=await y.from("cva_projects").update(l).eq("id",r);if(!w){v=null;break}if(v=w,!/abort|timeout|fetch|network|504|544/i.test(String(w.message||""))||b===3)break;await new Promise(A=>setTimeout(A,400*b))}catch(w){if(v=w,!/abort|timeout|fetch|network/i.test(String((w==null?void 0:w.message)||(w==null?void 0:w.name)||""))||b===3)break;await new Promise(A=>setTimeout(A,400*b))}if(v)throw v;Pe(b=>b.map(w=>w.id===r?{...w,pipelineStage:d,pm_data:m,...g}:w)),D(!0)}catch(l){alert("Error updating project data: "+((l==null?void 0:l.message)||String(l))),M(!0),x(!1)}},bt=async r=>{if(window.confirm(`Are you sure you want to permanently delete project ${r}? This will also delete any team assignments associated with it.`)){x(!0);try{const{error:d}=await y.from("cva_projects").delete().eq("id",r);if(d)throw d;await y.from("cva_assignments").delete().eq("projectId",r),await D(),alert(`Project ${r} deleted successfully.`)}catch(d){alert("Error deleting project: "+d.message),M(!0),x(!1)}}},It=async(r,d,m)=>{x(!0);try{const{error:g}=await y.from("cva_projects").update({startDate:d,estimatedEndDate:m}).eq("id",r);if(g)throw g;await D()}catch(g){alert("Error updating schedule: "+g.message),M(!0),x(!1)}},St=async r=>{x(!0);try{const d={id:Math.random().toString(36).substring(2,9),name:r,color:"bg-blue-500"},{error:m}=await y.from("cva_crews").insert([d]);if(m)throw m;await D()}catch(d){alert("Error creating crew: "+d.message),x(!1)}},_t=async r=>{x(!0);try{const d=Lr({...r,id:Math.random().toString(36).substring(2,9)}),{error:m}=await y.from("cva_assignments").insert([d]);if(m)throw m;await D()}catch(d){alert("Error creating assignment: "+d.message),x(!1)}},Ft=async r=>{x(!0);try{const{error:d}=await y.from("cva_assignments").delete().eq("id",r);if(d)throw d;await D()}catch(d){alert("Error deleting assignment: "+d.message),x(!1)}},Nt=async()=>{if(window.confirm("Are you sure you want to clear the entire schedule? This will delete all team assignments.")){x(!0);try{const{error:r}=await y.from("cva_assignments").delete().neq("id","");if(r)throw r;await D()}catch(r){alert("Error clearing schedule: "+r.message),x(!1)}}},ue=(r,d)=>{he(r||null),ge(d||null),j("Invoices")};return a?i.jsxs("div",{className:"min-h-screen bg-[#f8fafc]",children:[i.jsx(Xt,{currentUser:o,userPermissions:f,activeView:I,onViewChange:r=>{h(r,f)&&(j(r),localStorage.setItem("cva_active_view",r),ge(null),he(null))},onLogout:()=>{u(!1),c(null),localStorage.removeItem("cva_logged_user"),localStorage.removeItem("cva_active_view")},userName:(o==null?void 0:o.name)||"Administrator",isOpen:B,onClose:()=>z(!1),currentDivision:e,onDivisionChange:S}),i.jsxs("main",{className:"md:ml-64 p-4 md:p-10 min-h-screen transition-all duration-300",children:[i.jsxs("header",{className:"flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-8 md:mb-10",children:[i.jsxs("div",{className:"flex items-center gap-4",children:[i.jsx("button",{onClick:()=>z(!0),className:"md:hidden p-2 bg-white rounded-xl shadow-sm text-slate-600",children:i.jsx(Jt,{className:"w-6 h-6"})}),i.jsxs("div",{children:[i.jsxs("div",{className:"flex items-center gap-2.5",children:[i.jsx("h1",{className:"text-2xl md:text-3xl font-black text-[#0a192f] uppercase italic tracking-tighter leading-none",children:I}),i.jsx("span",{className:`text-[10px] font-black px-2.5 py-0.5 rounded-full uppercase tracking-wider ${e==="fencing"?"bg-emerald-100 text-emerald-800 border border-emerald-300":"bg-cyan-100 text-cyan-800 border border-cyan-300"}`,children:e==="fencing"?"Coastal VA Fencing":"Marine Construction"})]}),i.jsx("p",{className:`text-[10px] font-black uppercase tracking-widest mt-1 hidden md:block ${e==="fencing"?"text-emerald-600":"text-cyan-600"}`,children:e==="fencing"?"Fencing Operations Control • 100% Fully Insured":"Marine Operations Control • VA Class A Lic #2705188660"})]})]}),i.jsxs("div",{className:"flex flex-wrap items-center gap-2.5 w-full md:w-auto justify-between md:justify-end",children:[i.jsxs("div",{className:"flex items-center bg-white p-1 rounded-2xl shadow-sm border border-slate-200",children:[f.allowedDivisions.includes("marine")&&i.jsxs("button",{type:"button",onClick:()=>S("marine"),className:`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all cursor-pointer ${e==="marine"?"bg-[#0a192f] text-cyan-400 shadow-md scale-[1.02]":"text-slate-500 hover:text-slate-800 hover:bg-slate-50"}`,children:[i.jsx(Ze,{className:"w-3.5 h-3.5"}),i.jsx("span",{className:"hidden sm:inline",children:"Marine Construction"}),i.jsx("span",{className:"sm:hidden",children:"Marine"})]}),f.allowedDivisions.includes("fencing")&&i.jsxs("button",{type:"button",onClick:()=>S("fencing"),className:`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all cursor-pointer ${e==="fencing"?"bg-gradient-to-r from-emerald-600 to-teal-700 text-white shadow-md scale-[1.02]":"text-slate-500 hover:text-slate-800 hover:bg-slate-50"}`,children:[i.jsx(fe,{className:"w-3.5 h-3.5"}),i.jsx("span",{className:"hidden sm:inline",children:"Coastal VA Fencing"}),i.jsx("span",{className:"sm:hidden",children:"Fencing"})]})]}),i.jsxs("button",{type:"button",onClick:Te,disabled:H,title:"Limpiar caché local y cargar la última versión y datos del sistema",className:"flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-cyan-200 bg-cyan-50 hover:bg-cyan-100 text-cyan-800 text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer shadow-sm active:scale-95 disabled:opacity-50",children:[i.jsx(Je,{className:`w-3.5 h-3.5 text-cyan-600 ${H?"animate-spin":""}`}),i.jsx("span",{children:H?"Actualizando...":"Actualizar Local"})]}),i.jsxs("button",{onClick:()=>D(!1),disabled:F,title:"Click to refresh data now",className:`flex items-center gap-2 px-3 py-2 rounded-xl border text-[9px] font-black uppercase tracking-widest transition-all hover:bg-slate-200 cursor-pointer ${q?"bg-red-100 border-red-200 text-red-600":"bg-slate-100 border-slate-200 text-slate-600"}`,children:[i.jsx(Kt,{className:`w-3 h-3 ${F?"animate-spin text-cyan-600":q?"text-red-500":"text-emerald-500"}`}),F?"SYNCING...":q?"SYNC ERROR":"LIVE SYNC"]})]})]}),ve&&i.jsx("div",{className:"fixed inset-0 bg-[#0a192f]/80 backdrop-blur-sm z-[100] flex items-center justify-center p-4",children:i.jsx(_.Suspense,{fallback:i.jsx("div",{className:"bg-white rounded-2xl p-6 text-xs font-bold text-slate-600 shadow-xl",children:"Loading payment form..."}),children:i.jsx(_r,{project:ve.project,invoiceId:ve.invoiceId,onSave:ft,onCancel:()=>Z(null)})})}),(()=>{const r=G.filter(l=>e==="all"?!0:(l.division||Ee(l))===e),d=new Set(r.map(l=>l.id)),m=we.filter(l=>e==="all"?!0:d.has(l.projectId)),g=Be.filter(l=>e==="all"?!0:d.has(l.projectId));return i.jsxs(_.Suspense,{fallback:i.jsxs("div",{className:"flex flex-col items-center justify-center py-24 text-slate-400 gap-3",children:[i.jsx(Je,{className:"w-7 h-7 animate-spin text-cyan-500"}),i.jsx("span",{className:"text-xs font-black uppercase tracking-widest",children:"Loading module..."})]}),children:[I==="Home"&&h("Home")&&i.jsx(vr,{projects:r,payments:g,invoices:m}),I==="Invoices"&&h("Invoices")&&i.jsx(Sr,{projects:r,invoices:m,currentDivision:e,initialInvoice:ot,initialProject:it,onGenerateInvoice:wt,onAddPayment:(l,v)=>{const b=G.find(w=>w.id===l);b&&Z({project:b,invoiceId:v})},onDeleteInvoice:He,onClose:()=>{ge(null),he(null),j("Invoices")}}),I==="Project Search"&&h("Project Search")&&i.jsx(wr,{projects:r,invoices:m,onAddPayment:(l,v)=>{const b=G.find(w=>w.id===l);b&&Z({project:b,invoiceId:v})},onAddExpense:be,onUpdateExpense:ce,onDeleteExpense:de,onChangeOrder:Ie,onPrintInvoice:l=>ue(void 0,l),onViewDetails:()=>{},onGenerateNewInvoice:l=>ue(l,void 0),onDeleteInvoice:He}),I==="Completed Projects"&&h("Completed Projects")&&i.jsx(Nr,{projects:r,invoices:m,payments:g,onUpdateExpense:ce,onDeleteExpense:de}),I==="Active Projects"&&h("Active Projects")&&i.jsx(jr,{projects:r,invoices:m,payments:g,onAddPayment:(l,v)=>{const b=G.find(w=>w.id===l);b&&Z({project:b,invoiceId:v})},onAddExpense:be,onUpdateExpense:ce,onDeleteExpense:de,onChangeOrder:Ie,onGenerateNewInvoice:l=>ue(l,void 0),onMoveToSigned:ht,onMoveToFinished:vt}),(I==="Sign Contracts"||I==="Pending Projects")&&h("Sign Contracts")&&i.jsx(Er,{projects:r,invoices:m,payments:g,onAddPayment:(l,v)=>{const b=G.find(w=>w.id===l);b&&Z({project:b,invoiceId:v})},onAddExpense:be,onUpdateExpense:ce,onDeleteExpense:de,onChangeOrder:Ie,onGenerateNewInvoice:l=>ue(l,void 0),onMoveToActive:gt}),I==="New Contract"&&h("New Contract")&&i.jsx(yr,{currentDivision:e,onSave:yt,onCancel:()=>j(p(f))}),I==="Payments Made"&&h("Payments Made")&&i.jsx(xr,{payments:g,projects:r}),I==="Quotes"&&h("Quotes")&&i.jsx(er,{viewName:"AI Estimator",children:i.jsx(br,{activeDivision:e,onDivisionChange:S,allProjects:G,onProposalSaved:async l=>{var A,U;if(!l.projectId)return;const v=G.find(T=>T.id===l.projectId);if(!v)return;let b={};try{b=v.pm_data?JSON.parse(v.pm_data):{}}catch{}b.proposal={...b.proposal,number:l.proposalNumber,title:l.projectTitle,scope:l.scopeOfWork,price:l.totalPrice,version:(((A=b.proposal)==null?void 0:A.version)||0)+1,status:l.docType==="contract"?"Accepted":((U=b.proposal)==null?void 0:U.status)||"Sent",aiProposalId:l.id,docType:l.docType,division:l.division,sections:Array.isArray(l.sections)?l.sections:[],otherWorkCost:l.otherWorkCost||"",otherWorkDescription:l.otherWorkDescription||"",showProjectSummary:l.showProjectSummary!==!1,manualMode:!!l.manualMode},b.checklist={...b.checklist,createProposal:!0};const w=v.pipelineStage||"NEW LEAD",V=w==="NEW LEAD"||w==="AWAITING PROPOSAL"||w==="SITE VISIT"?"PROPOSAL":w;await Se(v.id,V,JSON.stringify(b))},onConvertToContract:async l=>{var T,$,O,R;if(!l.projectId)return;const v=G.find(K=>K.id===l.projectId);if(!v)return;const b=new Date().toISOString().split("T")[0];let w={};try{w=v.pm_data?JSON.parse(v.pm_data):{}}catch{}w.proposal={...w.proposal,number:l.proposalNumber,title:l.projectTitle,scope:l.scopeOfWork,price:l.totalPrice,status:"Accepted",aiProposalId:l.id,docType:"contract",division:l.division,sections:Array.isArray(l.sections)?l.sections:[],otherWorkCost:l.otherWorkCost||"",otherWorkDescription:l.otherWorkDescription||"",showProjectSummary:l.showProjectSummary!==!1,manualMode:!!l.manualMode},w.contract={...w.contract,number:l.proposalNumber,date:((T=w.contract)==null?void 0:T.date)||b,amount:($=w.checklist)!=null&&$.signContract&&(((O=w.contract)==null?void 0:O.amount)||v.totalAmount)||0,signed:((R=w.contract)==null?void 0:R.signed)||!1,notes:l.projectTitle,aiProposalId:l.id},w.checklist={...w.checklist,createProposal:!0};const V=v.pipelineStage||"NEW LEAD",U=["NEW LEAD","AWAITING PROPOSAL","SITE VISIT","PROPOSAL","OSCAR APPROVED","PROPOSAL SENT"].includes(V)?"APPROVED":V;await Se(v.id,U,JSON.stringify(w))}})}),I==="User Management"&&h("User Management")&&i.jsx(Ir,{users:ye,projects:r,payments:g,invoices:m,userPermissionsMap:s,onAddUser:async(l,v)=>{const b=Or({...l,id:Math.random().toString(36).substring(2,9),createdAt:new Date().toISOString()}),{error:w}=await y.from("cva_users").insert([b]);if(w){alert("Error creating user: "+w.message);return}if(v){const V=l.username.toLowerCase().trim(),A={...s,[V]:v};n(A),localStorage.setItem("cva_user_permissions_map",JSON.stringify(A)),await y.from("cva_settings").upsert({key:"user_permissions_map",value:JSON.stringify(A)})}D()},onUpdateUserPermissions:at,onDeleteUser:async l=>{window.confirm("Are you sure you want to delete this user?")&&(await y.from("cva_users").delete().eq("id",l),D())},onImportData:l=>{alert("Import not supported in Direct Mode.")},onRefreshLocal:Te}),I==="Schedule"&&h("Schedule")&&i.jsx(Fr,{projects:r,allProjects:G,crews:ze,assignments:Me,activeDivision:e,canViewFinancials:f.canViewFinancials,canEditProjects:f.canEditProjects,onUpdateDates:It,onAddCrew:St,onAddAssignment:_t,onDeleteAssignment:Ft,onClearAllAssignments:Nt,onCreatePMProject:xt,onUpdateProjectPM:Se,onDeleteProject:bt,zapierWebhookUrl:ut,onUpdateWebhookUrl:mt})]})})()]})]}):i.jsx("div",{className:"min-h-screen bg-[#0a192f] flex flex-col items-center justify-center p-4",children:i.jsxs("div",{className:"max-w-sm w-full bg-white rounded-[2.5rem] shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-500",children:[i.jsxs("div",{className:"p-10 bg-[#0a192f] text-center border-b-4 border-cyan-400",children:[i.jsx("div",{className:"bg-cyan-500 p-3 rounded-2xl inline-block mb-4",children:i.jsx(fe,{className:"text-white w-8 h-8"})}),i.jsx("h1",{className:"text-2xl font-black text-white italic uppercase tracking-tighter leading-none",children:"COASTAL VA"}),i.jsx("p",{className:"text-cyan-400 text-[10px] font-bold tracking-[0.4em] uppercase mt-2",children:"Marine Construction System"})]}),i.jsxs("form",{onSubmit:pt,className:"p-10 space-y-4",children:[i.jsx("input",{type:"text",required:!0,className:"w-full px-6 py-4 bg-slate-50 border-2 border-transparent focus:border-cyan-400 rounded-2xl outline-none font-bold text-slate-700",placeholder:"Username",value:k.username,onChange:r=>E({...k,username:r.target.value})}),i.jsx("input",{type:"password",required:!0,className:"w-full px-6 py-4 bg-slate-50 border-2 border-transparent focus:border-cyan-400 rounded-2xl outline-none font-bold text-slate-700",placeholder:"Password",value:k.password,onChange:r=>E({...k,password:r.target.value})}),i.jsx("button",{type:"submit",className:"w-full py-4 bg-cyan-600 hover:bg-cyan-500 text-white rounded-2xl font-black uppercase tracking-widest shadow-lg transition-all active:scale-95",children:"Log In"}),i.jsx("p",{className:"text-[8px] text-slate-400 font-bold uppercase text-center mt-6 tracking-widest",children:"Coastal VA Operations Command"})]})]})})},Ye=document.getElementById("root");if(Ye){Ut.createRoot(Ye).render(i.jsx(Rr,{}));const t=document.getElementById("initial-loader");t&&(t.style.opacity="0",setTimeout(()=>t.style.display="none",500))}export{Ce as A,sr as D,ie as F,Zr as G,Ae as a,nr as b,ar as c,Xe as d,qr as e,Y as f,Ee as g,ur as h,te as i,ee as j,Qr as k,Hr as l,Yr as m,Jr as n,Kr as o,$r as p,Vr as q,Oe as r,y as s,Wr as t,Gr as u};
