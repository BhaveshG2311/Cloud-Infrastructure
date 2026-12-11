import {useState} from 'react'
import axios from 'axios'
const initial={app_name:'my-hybrid-app',provider:'AWS',deployment:'Hybrid',compute:'EC2',hypervisor:'KVM',region:'ap-south-1',app_port:8080,replicas:2,container_image:'my-hybrid-app:latest',firewall_rules:[{name:'Allow HTTPS',protocol:'TCP',port:443,source:'203.0.113.10/32'}]}
export default function App(){
 const [c,S]=useState(initial),[files,F]=useState({}),[chosen,C]=useState(''),[msg,M]=useState('')
 const set=(k,v)=>S(p=>({...p,[k]:v}))
 async function generate(){try{const r=await axios.post('/api/generate',c);F(r.data.files);C(Object.keys(r.data.files)[0]);M('Configuration generated. Review and edit the files below.')}catch(e){M(JSON.stringify(e.response?.data?.detail||'Backend unavailable. Start FastAPI first.'))}}
 async function download(){try{const r=await axios.post('/api/export',c,{responseType:'blob'});const u=URL.createObjectURL(r.data),a=document.createElement('a');a.href=u;a.download='hybrid-cloud-generated-config.zip';a.click();URL.revokeObjectURL(u);M('Generated configuration ZIP downloaded.')}catch(e){M('Export failed. Check backend and settings.')}}
 const edit=(i,k,v)=>set('firewall_rules',c.firewall_rules.map((r,n)=>n===i?{...r,[k]:v}:r))
 return <main><header><b className="logo">HC</b><div><b>Hybrid Cloud Platform</b><small>Infrastructure & CI/CD workspace</small></div><span className="status">● Ready</span></header>
 <section className="hero"><p>INFRASTRUCTURE WORKSPACE</p><h1>Design your cloud environment.</h1><p>Configure cloud, deployment model, hypervisor and security. Generate editable infrastructure and Jenkins pipeline files.</p></section>
 <aside><b>Pipeline-only deployment:</b> This app does not deploy directly. Provisioning and application deployment must run through Jenkins with review and approval.</aside>
 <div className="grid">
 <section className="card"><h2>01 · Cloud configuration</h2>
 <label>Application name<input value={c.app_name} onChange={e=>set('app_name',e.target.value)}/></label>
 <label>Deployment model<select value={c.deployment} onChange={e=>set('deployment',e.target.value)}>{['Public','Private','Hybrid'].map(x=><option>{x}</option>)}</select></label>
 <label>Cloud provider<select value={c.provider} onChange={e=>set('provider',e.target.value)}>{['AWS','Azure','GCP','Oracle'].map(x=><option>{x}</option>)}</select></label>
 {c.provider==='AWS'&&<label>AWS compute<select value={c.compute} onChange={e=>set('compute',e.target.value)}><option>EC2</option><option>Lambda</option></select></label>}
 <label>Hypervisor<select value={c.hypervisor} onChange={e=>set('hypervisor',e.target.value)}>{['VMware ESXi','KVM','Microsoft Hyper-V','Xen','VirtualBox','Custom'].map(x=><option>{x}</option>)}</select></label>
 <div className="row"><label>Region/location<input value={c.region} onChange={e=>set('region',e.target.value)}/></label><label>App port<input type="number" value={c.app_port} onChange={e=>set('app_port',+e.target.value)}/></label></div>
 <div className="row"><label>Kubernetes replicas<input type="number" min="1" max="20" value={c.replicas} onChange={e=>set('replicas',+e.target.value)}/></label><label>Container image<input value={c.container_image} onChange={e=>set('container_image',e.target.value)}/></label></div>
 <p className="hint">Hypervisor selection is recorded. Actual private VM provisioning requires a compatible host/API and provider-specific adapter. Not every hypervisor is available on every public cloud.</p></section>
 <section className="card"><h2>02 · Firewall & security</h2><p className="hint">Default inbound policy: DENY. Add trusted source CIDRs and apply equivalent rules in your cloud firewall or private hypervisor firewall.</p>
 {c.firewall_rules.map((r,i)=><div className="rule" key={i}><b>Rule {i+1}</b><button className="remove" onClick={()=>set('firewall_rules',c.firewall_rules.filter((_,n)=>n!==i))}>Remove</button>
 <label>Name<input value={r.name} onChange={e=>edit(i,'name',e.target.value)}/></label><div className="row"><label>Protocol<select value={r.protocol} onChange={e=>edit(i,'protocol',e.target.value)}><option>TCP</option><option>UDP</option><option>ICMP</option></select></label><label>Port<input type="number" value={r.port} onChange={e=>edit(i,'port',+e.target.value)}/></label></div>
 <label>Source CIDR<input value={r.source} onChange={e=>edit(i,'source',e.target.value)}/></label></div>)}
 <button className="secondary" onClick={()=>set('firewall_rules',[...c.firewall_rules,{name:'New allow rule',protocol:'TCP',port:8080,source:'203.0.113.10/32'}])}>+ Add firewall rule</button>
 <p className="hint">Restrict SSH/RDP to trusted IPs. Use least-privilege IAM. Store secrets in Jenkins Credentials or a secret manager.</p></section></div>
 <section className="card"><h2>03 · Jenkins CI/CD pipeline</h2><div className="stages">{['Checkout','Validate','Tests','Security scan','Docker build','Docker push','Terraform plan','Manual approval','Provision via Jenkins','Kubernetes deploy'].map((x,i)=><span key={x}>{String(i+1).padStart(2,'0')} · {x}</span>)}</div><p className="hint">Generated Jenkinsfile includes validation, testing, scanning, container build/push, Terraform plan, approval and deployment stages. Configure credentials and agents in Jenkins.</p></section>
 <section className="generate"><div><h2>04 · Generate configuration</h2><p>Generate editable Terraform, Jenkins, Docker, Kubernetes and firewall files.</p></div><button onClick={generate}>Generate configuration</button><button className="secondary" onClick={download}>Download ZIP bundle</button></section>
 {msg&&<aside>{msg}</aside>}
 {Object.keys(files).length>0&&<section className="card"><h2>05 · Editable generated files</h2><div className="editor"><nav>{Object.keys(files).map(x=><button key={x} className={chosen===x?'selected':''} onClick={()=>C(x)}>{x}</button>)}</nav><textarea spellCheck="false" value={files[chosen]||''} onChange={e=>F(p=>({...p,[chosen]:e.target.value}))}/></div><p className="hint">You can edit generated files here. Download ZIP exports the current form settings; copy manual editor changes into the exported bundle before running Jenkins.</p></section>}
 <footer>Hybrid Cloud Platform · Review generated files before production use</footer></main>
}
