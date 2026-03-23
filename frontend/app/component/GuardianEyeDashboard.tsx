'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import {
  Upload, FileVideo, Image as ImageIcon, Send, AlertTriangle,
  CheckCircle, Loader2, MessageSquare, ShieldAlert, Flame,
  Users, Bell, X, Activity, Trash2, Camera,
  Circle, ChevronRight, Eye, Zap,
  BarChart2, Shield, Target, TrendingUp, Radio, Lock,
  Wifi, WifiOff, Link, Settings, User
} from 'lucide-react';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

type AlertType = 'fire' | 'smoke' | 'anomaly' | 'crowd' | 'safe' | 'system';
type AlertSeverity = 'critical' | 'warning' | 'info';
type CameraSource = 'webcam' | 'ip' | 'offline';

interface FireSmokeDetection {
  type: string;
  threat_level: string;
  detection: 'fire' | 'smoke';
  confidence: number;
  frame_number: number;
  timestamp_seconds: number;
  bbox: [number, number, number, number];
  message: string;
}

interface AnalysisResult {
  status: string;
  alerts: FireSmokeDetection[];
  detection_images?: string[];
  video_filename: string;
  total_detections: number;
  frames_processed: number;
  video_info?: Record<string, unknown>;
}

interface SecurityAlert {
  id: string;
  message: string;
  type: AlertType;
  severity: AlertSeverity;
  timestamp: string;
  source?: string;
  confidence?: number;
  frameNumber?: number;
  timestampSeconds?: number;
  bbox?: [number, number, number, number];
  detection?: string;
}

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

interface CameraFeed {
  id: number;
  name: string;
  location: string;
  source: CameraSource;
  ipUrl: string;
  isConnected: boolean;
  stream?: MediaStream;
  editingIp: boolean;
  tempIp: string;
}

const genId = () => Math.random().toString(36).substr(2, 9);
const getTime = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const fmtSecs = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const confPct = (v: number) => Math.round(v * 100);

export default function GuardianEyeSecuritySystem() {
  const [cameras, setCameras] = useState<CameraFeed[]>([
    { id: 1, name: 'CAM-01', location: 'Main Entrance', source: 'offline', ipUrl: '', isConnected: false, editingIp: false, tempIp: '' },
    { id: 2, name: 'CAM-02', location: 'Lobby',         source: 'offline', ipUrl: '', isConnected: false, editingIp: false, tempIp: '' },
    { id: 3, name: 'CAM-03', location: 'Parking Lot',   source: 'offline', ipUrl: '', isConnected: false, editingIp: false, tempIp: '' },
    { id: 4, name: 'CAM-04', location: 'Server Room',   source: 'webcam',  ipUrl: '', isConnected: false, editingIp: false, tempIp: '' },
  ]);
  const [selectedCam, setSelectedCam] = useState(4);
  const [isRecording, setIsRecording] = useState(false);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadType, setUploadType] = useState<'video' | 'frame'>('video');
  const [isProcessing, setIsProcessing] = useState(false);
  const [analysisResult, setAnalysisResult] = useState<AnalysisResult | null>(null);
  const [activeTab, setActiveTab] = useState<'alerts' | 'analysis' | 'chat'>('alerts');
  const [scanProgress, setScanProgress] = useState(0);

  const [alerts, setAlerts] = useState<SecurityAlert[]>([]);
  const [showBanner, setShowBanner] = useState(false);
  const [bannerMsg, setBannerMsg] = useState('');
  const [selectedAlert, setSelectedAlert] = useState<SecurityAlert | null>(null);
  const [systemStatus, setSystemStatus] = useState<'ONLINE' | 'SCANNING'>('ONLINE');

  const [chatInput, setChatInput] = useState('');
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [isChatLoading, setIsChatLoading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const videoRefs = useRef<Record<number, HTMLVideoElement | null>>({});
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatHistory]);

  useEffect(() => {
    (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 }, audio: false });
        const vid = videoRefs.current[4];
        if (vid) vid.srcObject = stream;
        setCameras(prev => prev.map(c => c.id === 4 ? { ...c, isConnected: true, stream, source: 'webcam' } : c));
      } catch {
        addAlertFn('Webcam access denied — check browser permissions', 'system', 'warning');
      }
    })();
    return () => { cameras.forEach(c => c.stream?.getTracks().forEach(t => t.stop())); };
  }, []);

  const addAlertFn = (
    message: string, type: AlertType, severity: AlertSeverity,
    extra?: Partial<SecurityAlert>
  ) => {
    const a: SecurityAlert = { id: genId(), message, type, severity, timestamp: getTime(), source: 'SYSTEM', ...extra };
    setAlerts(prev => [a, ...prev.slice(0, 99)]);
    if (severity === 'critical') { setBannerMsg(message); setShowBanner(true); setTimeout(() => setShowBanner(false), 6000); }
  };

  const addAlert = useCallback(addAlertFn, []);

  const connectIpCamera = (camId: number) => {
    setCameras(prev => prev.map(c => {
      if (c.id !== camId) return c;
      const url = c.tempIp.trim();
      if (!url) return { ...c, editingIp: false };
      return { ...c, ipUrl: url, source: 'ip', isConnected: true, editingIp: false };
    }));
    addAlertFn(`IP Camera connected — CAM-0${camId}`, 'system', 'info', { source: `CAM-0${camId}` });
  };

  const disconnectCamera = (camId: number) => {
    setCameras(prev => prev.map(c => {
      if (c.id !== camId) return c;
      c.stream?.getTracks().forEach(t => t.stop());
      return { ...c, source: 'offline', isConnected: false, ipUrl: '', stream: undefined };
    }));
    addAlertFn(`CAM-0${camId} disconnected`, 'system', 'info');
  };

  const toggleRecording = () => {
    const vid = videoRefs.current[4];
    const stream = vid?.srcObject as MediaStream;
    if (!isRecording) {
      if (!stream) return;
      const mr = new MediaRecorder(stream);
      mediaRecorderRef.current = mr;
      recordedChunksRef.current = [];
      mr.ondataavailable = e => { if (e.data.size > 0) recordedChunksRef.current.push(e.data); };
      mr.start(); setIsRecording(true);
      addAlertFn('Recording started — CAM-04', 'system', 'info');
    } else {
      mediaRecorderRef.current?.stop(); setIsRecording(false);
      addAlertFn('Recording saved — CAM-04', 'system', 'info');
    }
  };

  const captureFrame = (camId: number = selectedCam) => {
    const vid = videoRefs.current[camId];
    if (!vid || !canvasRef.current) return;
    const c = canvasRef.current;
    c.width = vid.videoWidth || 640; c.height = vid.videoHeight || 480;
    c.getContext('2d')?.drawImage(vid, 0, 0);
    c.toBlob(blob => {
      if (!blob) return;
      const file = new File([blob], `frame-cam${camId}-${Date.now()}.png`, { type: 'image/png' });
      setSelectedFile(file); setUploadType('frame');
      addAlertFn(`Frame captured from CAM-0${camId}`, 'system', 'info');
    }, 'image/png');
  };

  const handleAnalysis = async () => {
    if (!selectedFile) return;
    setIsProcessing(true); setSystemStatus('SCANNING'); setAnalysisResult(null); setScanProgress(0);
    const progIv = setInterval(() => setScanProgress(p => { if (p >= 88) { clearInterval(progIv); return 88; } return p + Math.random() * 9; }), 350);
    const fd = new FormData();
    fd.append(uploadType === 'video' ? 'video' : 'file', selectedFile);
    try {
      const res = await fetch(`${API_URL}${uploadType === 'video' ? '/fire-smoke-detector/video' : '/process-frame/'}`, { method: 'POST', body: fd });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: AnalysisResult = await res.json();
      clearInterval(progIv); setScanProgress(100); setAnalysisResult(data); setActiveTab('analysis');
      if (data.alerts.length === 0) {
        addAlertFn('Scan complete — No threats detected', 'safe', 'info', { source: selectedFile.name });
      } else {
        data.alerts.forEach(a => addAlertFn(a.message, a.detection as AlertType, 'critical', {
          source: data.video_filename, confidence: a.confidence,
          frameNumber: a.frame_number, timestampSeconds: a.timestamp_seconds,
          bbox: a.bbox, detection: a.detection,
        }));
        const fires = data.alerts.filter(a => a.detection === 'fire').length;
        const smokes = data.alerts.filter(a => a.detection === 'smoke').length;
        if (fires > 0) addAlertFn(`🔥 FIRE: ${fires} detection${fires > 1 ? 's' : ''} found`, 'fire', 'critical');
        if (smokes > 0) addAlertFn(`💨 SMOKE: ${smokes} detection${smokes > 1 ? 's' : ''} found`, 'smoke', 'critical');
      }
    } catch (err) {
      clearInterval(progIv); setScanProgress(0);
      addAlertFn(`Analysis failed — ${(err as Error).message}`, 'system', 'critical');
    } finally {
      setIsProcessing(false); setSystemStatus('ONLINE');
      setTimeout(() => setScanProgress(0), 2500);
    }
  };

  const handleChatSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    const msg = chatInput.trim();
    setChatHistory(p => [...p, { role: 'user', content: msg }]);
    setChatInput(''); setIsChatLoading(true);
    try {
      const res = await fetch(`${API_URL}/chat/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: msg }) });
      const d = await res.json();
      setChatHistory(p => [...p, { role: 'assistant', content: d.response }]);
    } catch {
      setChatHistory(p => [...p, { role: 'assistant', content: 'Guardian AI is temporarily unavailable.' }]);
    } finally { setIsChatLoading(false); }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault(); setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (!file) return;
    setSelectedFile(file); setUploadType(file.type.startsWith('video/') ? 'video' : 'frame');
  };

  const criticalCount = alerts.filter(a => a.severity === 'critical').length;
  const fireCount    = alerts.filter(a => a.type === 'fire').length;
  const smokeCount   = alerts.filter(a => a.type === 'smoke').length;
  const liveCount    = cameras.filter(c => c.isConnected).length;
  const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

  const sevStyle = (s: AlertSeverity) => ({
    critical: { bg: 'rgba(220,38,38,0.07)',  border: 'rgba(220,38,38,0.18)',  dot: '#dc2626', text: '#dc2626'  },
    warning:  { bg: 'rgba(217,119,6,0.07)',  border: 'rgba(217,119,6,0.18)',  dot: '#d97706', text: '#d97706'  },
    info:     { bg: 'rgba(37,99,235,0.05)',   border: 'rgba(37,99,235,0.14)', dot: '#2563eb', text: '#2563eb'  },
  }[s]);

  const typeIcon = (t: AlertType, cls = 'w-3.5 h-3.5') => ({
    fire:    <Flame className={cls} />,
    smoke:   <Activity className={cls} />,
    anomaly: <AlertTriangle className={cls} />,
    crowd:   <Users className={cls} />,
    safe:    <CheckCircle className={cls} />,
    system:  <Radio className={cls} />,
  }[t]);

  return (
    <div style={{ minHeight: '100vh', fontFamily: "'DM Sans', system-ui, sans-serif" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,300;0,9..40,400;0,9..40,500;0,9..40,600;0,9..40,700;1,9..40,400&family=DM+Mono:wght@400;500;600&display=swap');
        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
        .mono { font-family: 'DM Mono', monospace !important; }

        /* ── PAGE BACKGROUND: Clean Enterprise Slate ── */
        body {
          background-color: #f1f5f9;
          background-image: 
            radial-gradient(ellipse 800px 800px at 15% -5%, rgba(255, 69, 0, 0.04) 0%, transparent 70%),
            radial-gradient(ellipse 800px 800px at 85% 105%, rgba(37, 99, 235, 0.04) 0%, transparent 70%);
          min-height: 100vh;
          margin: 0;
        }

        /* Subtle dot grid over bg */
        .dot-grid::before {
          content: '';
          position: fixed; inset: 0; pointer-events: none; z-index: 0;
          background-image: radial-gradient(rgba(15, 23, 42, 0.04) 1px, transparent 1px);
          background-size: 24px 24px;
        }

        /* ── NAVBAR STYLES ── */
        .soc-navbar {
          position: sticky;
          top: 0;
          z-index: 50;
          background: rgba(255, 255, 255, 0.85);
          backdrop-filter: blur(20px);
          -webkit-backdrop-filter: blur(20px);
          border-bottom: 1px solid rgba(15, 23, 42, 0.08);
          box-shadow: 0 4px 20px rgba(0, 0, 0, 0.02);
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 0 24px;
          height: 72px;
        }

        /* Glass card updated for cleaner look */
        .glass {
          background: rgba(255, 255, 255, 0.85);
          backdrop-filter: blur(16px);
          -webkit-backdrop-filter: blur(16px);
          border: 1px solid rgba(255, 255, 255, 1);
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.03), 0 1px 2px rgba(0,0,0,0.02);
          border-radius: 20px;
        }
        .glass-sm {
          background: rgba(255, 255, 255, 0.7);
          backdrop-filter: blur(12px);
          border: 1px solid rgba(255, 255, 255, 0.9);
          box-shadow: 0 2px 8px rgba(0, 0, 0, 0.04);
          border-radius: 14px;
        }

        /* Stat pills in Navbar */
        .nav-stat { 
          display: flex; flex-direction: column; justify-content: center;
          padding: 0 16px; border-right: 1px solid rgba(15,23,42,0.08);
          height: 40px;
        }
        .nav-stat:last-child { border-right: none; }
        .nav-stat-lbl { font-size: 9px; color: #64748b; letter-spacing: 0.1em; text-transform: uppercase; margin-bottom: 2px;}
        .nav-stat-val { font-size: 14px; font-weight: 600; line-height: 1; }

        /* Camera tiles */
        .cam-tile {
          background: #0f172a;
          border: 1px solid rgba(255,255,255,0.1);
          border-radius: 16px;
          overflow: hidden;
          cursor: pointer;
          transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
          aspect-ratio: 16 / 9;
          position: relative;
        }
        .cam-tile:hover { 
          border-color: rgba(255,100,0,0.5); 
          box-shadow: 0 8px 24px rgba(255,80,0,0.12); 
          transform: translateY(-2px);
        }
        .cam-tile.sel { 
          border-color: #ff4500 !important; 
          box-shadow: 0 0 0 2px rgba(255,69,0,0.2), 0 12px 32px rgba(255,80,0,0.15); 
        }

        /* Scanlines overlay */
        .scanlines { background: repeating-linear-gradient(0deg, rgba(255,255,255,0.015) 0px, rgba(255,255,255,0.015) 1px, transparent 1px, transparent 4px); position:absolute; inset:0; pointer-events:none; z-index:2; }

        /* IP modal */
        .ip-modal { position:absolute; inset:0; z-index:20; background:rgba(15,23,42,0.85); backdrop-filter:blur(8px); border-radius:14px; display:flex; align-items:center; justify-content:center; }

        /* Tabs */
        .tab { padding:8px 18px; border-radius:12px; font-size:13px; font-weight:600; cursor:pointer; transition:all 0.2s; border:1px solid transparent; display:flex; align-items:center; gap:8px; color:#64748b; background:transparent; font-family:'DM Sans',sans-serif; }
        .tab:hover { background:rgba(15,23,42,0.04); color:#0f172a; }
        .tab.on { background:#fff; color:#ff4500; border:1px solid rgba(15,23,42,0.06); box-shadow:0 2px 8px rgba(0,0,0,0.04); }

        /* Buttons */
        .btn-fire  { background:linear-gradient(135deg,#ff4500,#ff7300); color:white; border:none; box-shadow:0 4px 12px rgba(255,69,0,0.25); cursor:pointer; transition:all 0.2s; }
        .btn-fire:hover:not(:disabled)  { transform:translateY(-1px); box-shadow:0 6px 16px rgba(255,69,0,0.35); }
        .btn-fire:disabled              { opacity:0.5; cursor:not-allowed; }
        .btn-ghost { background:rgba(255,255,255,0.8); border:1px solid rgba(15,23,42,0.08); color:#334155; cursor:pointer; transition:all 0.2s; }
        .btn-ghost:hover { background:white; border-color:rgba(15,23,42,0.15); box-shadow:0 2px 6px rgba(0,0,0,0.03); }
        .btn-red   { background:linear-gradient(135deg,#dc2626,#ef4444); color:white; border:none; box-shadow:0 3px 10px rgba(220,38,38,0.25); cursor:pointer; }

        /* Type toggle */
        .type-toggle { background:rgba(15,23,42,0.04); border-radius:14px; padding:4px; display:flex; gap:4px; }
        .type-opt { flex:1; padding:8px; border:none; border-radius:10px; font-size:12px; font-weight:600; cursor:pointer; transition:all 0.2s; display:flex; align-items:center; justify-content:center; gap:6px; font-family:'DM Mono',monospace; color:#64748b; background:transparent; }
        .type-opt.on { background:white; color:#ff4500; box-shadow:0 2px 8px rgba(0,0,0,0.06); }

        /* Drop zone */
        .drop-z { border:2px dashed rgba(15,23,42,0.15); border-radius:16px; cursor:pointer; transition:all 0.2s; background:rgba(255,255,255,0.5); text-align:center; padding:32px 20px; }
        .drop-z:hover,.drop-z.drag { border-color:rgba(255,69,0,0.4); background:rgba(255,69,0,0.02); }
        .drop-z.has  { border-color:rgba(16,185,129,0.4); background:rgba(16,185,129,0.02); }

        /* Input */
        .inp { background:rgba(255,255,255,0.9); border:1px solid rgba(15,23,42,0.1); border-radius:12px; padding:12px 16px; font-size:13px; color:#0f172a; width:100%; outline:none; transition:all 0.2s; font-family:'DM Sans',sans-serif; }
        .inp:focus { background:white; border-color:rgba(255,69,0,0.4); box-shadow:0 0 0 4px rgba(255,69,0,0.08); }
        .inp::placeholder { color:#94a3b8; }

        /* IP input (dark context) */
        .inp-dark { background:rgba(15,23,42,0.6); border:1px solid rgba(255,255,255,0.15); border-radius:10px; padding:10px 14px; font-size:12px; color:white; width:100%; outline:none; font-family:'DM Mono',monospace; }
        .inp-dark:focus { border-color:rgba(255,120,0,0.5); }
        .inp-dark::placeholder { color:rgba(255,255,255,0.3); }

        /* Alert rows */
        .a-row { border-radius:14px; cursor:pointer; transition:all 0.2s; margin-bottom:8px; }
        .a-row:hover { transform:translateX(2px); }

        /* Scrollbar */
        .scroll::-webkit-scrollbar { width:6px; }
        .scroll::-webkit-scrollbar-track { background:transparent; }
        .scroll::-webkit-scrollbar-thumb { background:rgba(15,23,42,0.1); border-radius:6px; }
        .scroll::-webkit-scrollbar-thumb:hover { background:rgba(255,69,0,0.3); }

        /* Animations */
        @keyframes fadeUp { from{opacity:0;transform:translateY(10px)} to{opacity:1;transform:translateY(0)} }
        @keyframes blink  { 0%,100%{opacity:1} 50%{opacity:0.3} }
        @keyframes shimmer { 0%{background-position:-200% 0} 100%{background-position:200% 0} }
        @keyframes pulsering { 0%{transform:scale(0.8);opacity:0.8} 100%{transform:scale(2.2);opacity:0} }

        .fade-up  { animation: fadeUp 0.3s ease-out forwards; }
        .blink    { animation: blink 1.5s ease-in-out infinite; }
        .shimmer-anim {
          background: linear-gradient(90deg, #ff4500 0%, #ff8c00 40%, #ff4500 80%);
          background-size: 200% 100%;
          animation: shimmer 1.5s linear infinite;
        }

        /* live dot pulse ring */
        .live-dot { position:relative; }
        .live-dot::after { content:''; position:absolute; inset:-4px; border-radius:50%; border:2px solid #10b981; animation:pulsering 2s cubic-bezier(0.215, 0.61, 0.355, 1) infinite; }

        /* Badge */
        .badge-live { background:linear-gradient(90deg,#ef4444,#ea580c); color:white; font-size:10px; font-weight:600; font-family:'DM Mono',monospace; padding:3px 8px; border-radius:6px; letter-spacing:0.1em; }

        /* Chat bubbles */
        .bubble-user { background:linear-gradient(135deg,#ff4500,#ea580c); color:white; border-radius:18px 18px 4px 18px; box-shadow:0 4px 12px rgba(255,69,0,0.2); }
        .bubble-ai   { background:white; color:#0f172a; border:1px solid rgba(15,23,42,0.06); border-radius:18px 18px 18px 4px; box-shadow:0 2px 8px rgba(0,0,0,0.04); }
      `}</style>

      {/* Critical banner */}
      {showBanner && (
        <div style={{ position:'fixed', top:0, left:0, right:0, zIndex:9999, background:'linear-gradient(90deg,#991b1b,#dc2626,#991b1b)', borderBottom:'1px solid #ef4444', padding:'12px 24px', display:'flex', alignItems:'center', justifyContent:'space-between', boxShadow:'0 4px 20px rgba(220,38,38,0.4)' }}>
          <div style={{ display:'flex', alignItems:'center', gap:14 }}>
            <Flame style={{ width:20, height:20, color:'#fecaca' }} className="blink" />
            <span className="mono" style={{ fontSize:11, fontWeight:600, color:'#fecaca', letterSpacing:'0.15em' }}>CRITICAL THREAT</span>
            <span style={{ fontSize:14, color:'white', fontWeight:500 }}>{bannerMsg}</span>
          </div>
          <button onClick={() => setShowBanner(false)} style={{ background:'rgba(255,255,255,0.2)', border:'none', borderRadius:'8px', padding:'6px', cursor:'pointer', color:'white', display:'flex', transition:'background 0.2s' }} onMouseOver={e => e.currentTarget.style.background='rgba(255,255,255,0.3)'} onMouseOut={e => e.currentTarget.style.background='rgba(255,255,255,0.2)'}>
            <X style={{ width:16, height:16 }} />
          </button>
        </div>
      )}

      {/* ── STICKY NAVBAR ────────────────────────────────────────── */}
      <nav className="soc-navbar" style={{ top: showBanner ? 45 : 0 }}>
        {/* Left: Brand & Identity */}
        <div style={{ display:'flex', alignItems:'center', gap:16 }}>
          <div style={{ position:'relative', width:40, height:40, borderRadius:12, display:'flex', alignItems:'center', justifyContent:'center', background:'linear-gradient(135deg,#ff4500,#ea580c)', boxShadow:'0 4px 12px rgba(255,69,0,0.3)' }}>
            <Shield style={{ width:20, height:20, color:'white' }} />
            <div className="live-dot" style={{ position:'absolute', top:-2, right:-2, width:10, height:10, borderRadius:'50%', background:'#10b981', border:'2px solid white' }} />
          </div>
          <div>
            <div style={{ display:'flex', alignItems:'center', gap:8 }}>
              <h1 style={{ fontSize:18, fontWeight:700, color:'#0f172a', letterSpacing:'-0.02em', margin:0 }}>GuardianEye</h1>
              <span className="mono" style={{ fontSize:10, fontWeight:600, padding:'2px 8px', borderRadius:8, background:'rgba(255,69,0,0.1)', color:'#ea580c', border:'1px solid rgba(255,69,0,0.2)' }}>Beta</span>
            </div>
            <p className="mono" style={{ fontSize:10, color:'#64748b', letterSpacing:'0.1em', marginTop:2 }}>SECURITY OPERATIONS CENTER</p>
          </div>
        </div>

        {/* Center: Global System Status */}
        <div style={{ display:'flex', alignItems:'center', gap:8, padding:'6px 16px', background:'rgba(15,23,42,0.03)', borderRadius:20, border:'1px solid rgba(15,23,42,0.06)' }}>
          <div className="blink" style={{ width:8, height:8, borderRadius:'50%', background: systemStatus === 'SCANNING' ? '#f59e0b' : '#10b981' }} />
          <span className="mono" style={{ fontSize:11, fontWeight:600, color: systemStatus === 'SCANNING' ? '#d97706' : '#059669', letterSpacing:'0.05em' }}>
            SYSTEM {systemStatus}
          </span>
        </div>

        {/* Right: Metrics & User */}
        <div style={{ display:'flex', alignItems:'center', height:'100%' }}>
          <div style={{ display:'flex', alignItems:'center', height:'100%', marginRight:16 }}>
            <div className="nav-stat">
              <span className="nav-stat-lbl">Live Feeds</span>
              <span className="nav-stat-val mono" style={{ color: '#059669' }}>{liveCount}/4</span>
            </div>
            <div className="nav-stat">
              <span className="nav-stat-lbl">Fire Alerts</span>
              <span className="nav-stat-val mono" style={{ color: fireCount > 0 ? '#dc2626' : '#64748b' }}>{fireCount}</span>
            </div>
            <div className="nav-stat">
              <span className="nav-stat-lbl">Smoke Alerts</span>
              <span className="nav-stat-val mono" style={{ color: smokeCount > 0 ? '#d97706' : '#64748b' }}>{smokeCount}</span>
            </div>
            <div className="nav-stat" style={{ paddingRight:0, borderRight:'none' }}>
              <span className="nav-stat-lbl">Local Time</span>
              <span className="nav-stat-val mono" style={{ color: '#334155' }}>{now}</span>
            </div>
          </div>
          
          {/* Action Icons */}
          <div style={{ display:'flex', alignItems:'center', gap:8, borderLeft:'1px solid rgba(15,23,42,0.08)', paddingLeft:16 }}>
            <button className="btn-ghost" style={{ width:38, height:38, borderRadius:10, padding:0, display:'flex', alignItems:'center', justifyContent:'center' }}>
              <Settings style={{ width:18, height:18, color:'#64748b' }} />
            </button>
            <button className="btn-ghost" style={{ width:38, height:38, borderRadius:10, padding:0, display:'flex', alignItems:'center', justifyContent:'center', background:'linear-gradient(135deg,#f1f5f9,#e2e8f0)' }}>
              <User style={{ width:18, height:18, color:'#475569' }} />
            </button>
          </div>
        </div>
      </nav>

      {/* ── MAIN CONTENT AREA ────────────────────────────────────── */}
      <div className="dot-grid" style={{ position:'relative', zIndex:1, maxWidth:1800, margin:'0 auto', padding:'24px 32px 60px' }}>

        {/* IP help banner */}
        <div className="glass-sm fade-up" style={{ padding:'12px 20px', marginBottom:20, display:'flex', alignItems:'center', gap:12, background:'rgba(255,247,237,0.8)', border:'1px solid rgba(255,100,0,0.15)', borderLeft:'4px solid #ff4500' }}>
          <div style={{ padding:8, background:'rgba(255,69,0,0.1)', borderRadius:8 }}>
            <Wifi style={{ width:16, height:16, color:'#ea580c' }} />
          </div>
          <p style={{ fontSize:13, color:'#9a3412', lineHeight:1.5 }}>
            <strong>Camera Pairing Instructions:</strong> For Android, install <strong>IP Webcam</strong> and Start Server. For iOS, use <strong>EpocCam</strong> or <strong>DroidCam</strong>. Tap <strong>CONNECT</strong> on any offline camera tile below to link the MJPEG stream.
          </p>
        </div>

        {/* ── CAMERA GRID ──────────────────────────────── */}
        <div className="fade-up" style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:16, marginBottom:24, animationDelay:'0.1s' }}>
          {cameras.map(cam => (
            <div key={cam.id} className={`cam-tile ${selectedCam === cam.id ? 'sel' : ''}`}
              onClick={() => setSelectedCam(cam.id)}>

              {cam.source === 'webcam' && cam.isConnected ? (
                <video ref={el => { videoRefs.current[cam.id] = el; }} autoPlay playsInline muted style={{ width:'100%', height:'100%', objectFit:'cover' }} />
              ) : cam.source === 'ip' && cam.isConnected ? (
                <img src={cam.ipUrl} alt={`${cam.name} stream`} style={{ width:'100%', height:'100%', objectFit:'cover', background:'#0b0f18' }}
                  onError={() => addAlertFn(`${cam.name} stream error`, 'system', 'warning')} />
              ) : (
                <div style={{ width:'100%', height:'100%', display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', gap:8, background:'linear-gradient(160deg,#0f172a,#020617)' }}>
                  <div style={{ padding:12, background:'rgba(255,255,255,0.03)', borderRadius:'50%', border:'1px solid rgba(255,255,255,0.05)' }}>
                    <Camera style={{ width:24, height:24, color:'#475569' }} />
                  </div>
                  <p className="mono" style={{ fontSize:11, color:'#64748b', letterSpacing:'0.05em' }}>OFFLINE</p>
                </div>
              )}

              <div className="scanlines" />

              {/* IP connect modal */}
              {cam.editingIp && (
                <div className="ip-modal" onClick={e => e.stopPropagation()}>
                  <div className="fade-up" style={{ padding:20, borderRadius:16, width:'90%', background:'rgba(30,41,59,0.95)', border:'1px solid rgba(255,255,255,0.1)', boxShadow:'0 10px 30px rgba(0,0,0,0.5)' }}>
                    <p className="mono" style={{ fontSize:10, color:'#fb923c', marginBottom:12, letterSpacing:'0.1em' }}>STREAM URL CONFIG</p>
                    <input className="inp-dark" placeholder="http://192.168.x.x:8080/video"
                      value={cam.tempIp}
                      onChange={e => setCameras(prev => prev.map(c => c.id === cam.id ? { ...c, tempIp: e.target.value } : c))}
                      onKeyDown={e => { if (e.key === 'Enter') connectIpCamera(cam.id); }}
                      onClick={e => e.stopPropagation()} autoFocus style={{ marginBottom:16 }} />
                    <div style={{ display:'flex', gap:10 }}>
                      <button onClick={e => { e.stopPropagation(); connectIpCamera(cam.id); }} className="btn-fire"
                        style={{ flex:1, padding:'10px 0', borderRadius:10, fontSize:12, fontWeight:600, display:'flex', alignItems:'center', justifyContent:'center', gap:6 }}>
                        <Wifi style={{width:14,height:14}} /> Connect
                      </button>
                      <button onClick={e => { e.stopPropagation(); setCameras(prev => prev.map(c => c.id === cam.id ? { ...c, editingIp:false, tempIp:'' } : c)); }}
                        style={{ padding:'10px 16px', borderRadius:10, fontSize:12, cursor:'pointer', background:'rgba(255,255,255,0.08)', border:'none', color:'white', transition:'background 0.2s' }}
                        onMouseOver={e=>e.currentTarget.style.background='rgba(255,255,255,0.12)'} onMouseOut={e=>e.currentTarget.style.background='rgba(255,255,255,0.08)'}>
                        Cancel
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Cam top bar */}
              <div style={{ position:'absolute', top:0, left:0, right:0, padding:'12px 14px', background:'linear-gradient(to bottom,rgba(0,0,0,0.8),transparent)', display:'flex', alignItems:'center', justifyContent:'space-between', zIndex:3 }}>
                <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                  {cam.isConnected && <span className="badge-live">LIVE</span>}
                  <span className="mono" style={{ fontSize:11, fontWeight:600, color:'white', textShadow:'0 2px 4px rgba(0,0,0,0.5)' }}>{cam.name}</span>
                </div>
              </div>

              {/* Cam bottom bar */}
              <div style={{ position:'absolute', bottom:0, left:0, right:0, padding:'12px 14px', background:'linear-gradient(to top,rgba(0,0,0,0.8),transparent)', display:'flex', alignItems:'center', justifyContent:'space-between', zIndex:3 }}>
                <span className="mono" style={{ fontSize:10, color:'rgba(255,255,255,0.7)' }}>{cam.location}</span>
                <div style={{ display:'flex', gap:6 }}>
                  {cam.id !== 4 && (
                    cam.isConnected ? (
                      <button onClick={e => { e.stopPropagation(); disconnectCamera(cam.id); }}
                        style={{ padding:'5px 10px', borderRadius:8, background:'rgba(220,38,38,0.8)', border:'1px solid rgba(255,255,255,0.2)', cursor:'pointer', display:'flex', alignItems:'center', gap:6, backdropFilter:'blur(4px)' }}>
                        <WifiOff style={{width:12,height:12,color:'white'}} />
                        <span className="mono" style={{fontSize:10,color:'white',fontWeight:600}}>DISC</span>
                      </button>
                    ) : (
                      <button onClick={e => { e.stopPropagation(); setCameras(prev => prev.map(c => c.id === cam.id ? { ...c, editingIp:true } : c)); }}
                        style={{ padding:'5px 10px', borderRadius:8, background:'rgba(255,69,0,0.8)', border:'1px solid rgba(255,255,255,0.2)', cursor:'pointer', display:'flex', alignItems:'center', gap:6, backdropFilter:'blur(4px)' }}>
                        <Link style={{width:12,height:12,color:'white'}} />
                        <span className="mono" style={{fontSize:10,color:'white',fontWeight:600}}>LINK</span>
                      </button>
                    )
                  )}
                  {cam.id === 4 && cam.isConnected && <>
                    <button onClick={e => { e.stopPropagation(); captureFrame(4); }}
                      style={{ padding:'6px 8px', borderRadius:8, background:'rgba(255,255,255,0.2)', backdropFilter:'blur(4px)', border:'1px solid rgba(255,255,255,0.3)', cursor:'pointer', display:'flex', transition:'background 0.2s' }} onMouseOver={e=>e.currentTarget.style.background='rgba(255,255,255,0.3)'} onMouseOut={e=>e.currentTarget.style.background='rgba(255,255,255,0.2)'}>
                      <ImageIcon style={{width:14,height:14,color:'white'}} />
                    </button>
                    <button onClick={e => { e.stopPropagation(); toggleRecording(); }}
                      style={{ padding:'6px 8px', borderRadius:8, background: isRecording ? 'rgba(220,38,38,0.9)' : 'rgba(255,255,255,0.2)', backdropFilter:'blur(4px)', border:'1px solid rgba(255,255,255,0.3)', cursor:'pointer', display:'flex', transition:'all 0.2s' }}>
                      <Circle style={{width:14,height:14,color:'white'}} className={isRecording ? 'blink' : ''} />
                    </button>
                  </>}
                </div>
              </div>

              {selectedCam === cam.id && (
                <div style={{ position:'absolute', inset:0, borderRadius:16, border:'2px solid #ff4500', pointerEvents:'none', zIndex:4, boxShadow:'inset 0 0 20px rgba(255,69,0,0.15)' }} />
              )}
            </div>
          ))}
        </div>

        {/* ── MAIN GRID (Scanner & Tabs) ─────────────────────────────────── */}
        <div className="fade-up" style={{ display:'grid', gridTemplateColumns:'1fr 2fr', gap:20, alignItems:'start', animationDelay:'0.2s' }}>

          {/* ── LEFT COLUMN ── */}
          <div style={{ display:'flex', flexDirection:'column', gap:20 }}>

            {/* Upload card */}
            <div className="glass" style={{ padding:24, display:'flex', flexDirection:'column', gap:18 }}>
              <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between' }}>
                <h2 style={{ fontSize:15, fontWeight:700, color:'#0f172a', display:'flex', alignItems:'center', gap:10 }}>
                  <div style={{ padding:6, background:'rgba(255,69,0,0.1)', borderRadius:8 }}>
                    <Eye style={{ width:16, height:16, color:'#ea580c' }} />
                  </div>
                  AI Threat Scanner
                </h2>
               
              </div>

              {/* Type toggle */}
              <div className="type-toggle">
                {(['video','frame'] as const).map(t => (
                  <button key={t} onClick={() => setUploadType(t)} className={`type-opt ${uploadType === t ? 'on' : ''}`}>
                    {t === 'video' ? <FileVideo style={{width:14,height:14}} /> : <ImageIcon style={{width:14,height:14}} />}
                    {t.toUpperCase()} MODE
                  </button>
                ))}
              </div>

              {/* Drop zone */}
              <div
                onDrop={handleDrop}
                onDragOver={e => { e.preventDefault(); setIsDragging(true); }}
                onDragLeave={() => setIsDragging(false)}
                onClick={() => fileInputRef.current?.click()}
                className={`drop-z ${isDragging ? 'drag' : ''} ${selectedFile ? 'has' : ''}`}>
                <input ref={fileInputRef} type="file" style={{ display:'none' }}
                  accept={uploadType === 'video' ? 'video/*' : 'image/*'}
                  onChange={e => { const f = e.target.files?.[0]; if (f) { setSelectedFile(f); setUploadType(f.type.startsWith('video/') ? 'video' : 'frame'); } }} />
                {selectedFile ? (
                  <div className="fade-up" style={{ display:'flex', flexDirection:'column', alignItems:'center', gap:8 }}>
                    <div style={{ width:44, height:44, borderRadius:12, background:'rgba(16,185,129,0.1)', border:'1px solid rgba(16,185,129,0.2)', display:'flex', alignItems:'center', justifyContent:'center' }}>
                      {uploadType === 'video' ? <FileVideo style={{width:20,height:20,color:'#059669'}} /> : <ImageIcon style={{width:20,height:20,color:'#059669'}} />}
                    </div>
                    <p style={{ fontSize:13, fontWeight:600, color:'#059669', maxWidth:'100%', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{selectedFile.name}</p>
                    <p className="mono" style={{ fontSize:11, color:'#64748b' }}>{(selectedFile.size/1024/1024).toFixed(2)} MB</p>
                    <button onClick={e => { e.stopPropagation(); setSelectedFile(null); }} className="mono" style={{ fontSize:10, fontWeight:600, color:'#94a3b8', background:'none', border:'none', cursor:'pointer', marginTop:4, padding:'4px 8px', borderRadius:6, transition:'background 0.2s' }} onMouseOver={e=>e.currentTarget.style.background='rgba(15,23,42,0.05)'} onMouseOut={e=>e.currentTarget.style.background='transparent'}>× REMOVE FILE</button>
                  </div>
                ) : (
                  <div style={{ display:'flex', flexDirection:'column', alignItems:'center', gap:8 }}>
                    <div style={{ width:44, height:44, borderRadius:12, background:'rgba(15,23,42,0.03)', border:'1px solid rgba(15,23,42,0.06)', display:'flex', alignItems:'center', justifyContent:'center' }}>
                      <Upload style={{ width:20, height:20, color:'#64748b' }} />
                    </div>
                    <p style={{ fontSize:13, color:'#334155', fontWeight:600 }}>Drag & drop {uploadType} here</p>
                    <p className="mono" style={{ fontSize:11, color:'#94a3b8' }}>Supports MP4, MOV, AVI, PNG, JPG</p>
                  </div>
                )}
              </div>

              {/* Progress */}
              {scanProgress > 0 && (
                <div className="fade-up" style={{ display:'flex', flexDirection:'column', gap:6, padding:'4px 0' }}>
                  <div style={{ display:'flex', justifyContent:'space-between' }}>
                    <span className="mono" style={{ fontSize:10, fontWeight:600, color:'#64748b' }}>NEURAL SCAN IN PROGRESS</span>
                    <span className="mono" style={{ fontSize:10, fontWeight:600, color:'#ea580c' }}>{Math.round(scanProgress)}%</span>
                  </div>
                  <div style={{ height:6, borderRadius:3, background:'rgba(15,23,42,0.06)', overflow:'hidden' }}>
                    <div className="shimmer-anim conf-fill" style={{ height:'100%', borderRadius:3, width:`${scanProgress}%` }} />
                  </div>
                </div>
              )}

              {/* Analyze button */}
              <button onClick={handleAnalysis} disabled={!selectedFile || isProcessing}
                className="btn-fire"
                style={{ width:'100%', padding:'14px 0', borderRadius:12, fontSize:14, fontWeight:700, display:'flex', alignItems:'center', justifyContent:'center', gap:8 }}>
                {isProcessing ? <><Loader2 style={{width:18,height:18}} className="blink" />Processing Scan…</> : <><Zap style={{width:18,height:18}} />Run Threat Analysis</>}
              </button>

              {/* Quick capture */}
              {cameras.some(c => c.isConnected) && (
                <div style={{ paddingTop:12, borderTop:'1px solid rgba(15,23,42,0.08)' }}>
                  <p className="mono" style={{ fontSize:10, color:'#64748b', fontWeight:600, letterSpacing:'0.1em', marginBottom:10 }}>MANUAL CONTROLS (CAM-0{selectedCam})</p>
                  <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:10 }}>
                    <button onClick={() => captureFrame(selectedCam)} className="btn-ghost"
                      style={{ padding:'10px 0', borderRadius:10, fontSize:12, fontWeight:600, display:'flex', alignItems:'center', justifyContent:'center', gap:6 }}>
                      <ImageIcon style={{width:14,height:14}} /> Capture Frame
                    </button>
                    <button onClick={toggleRecording}
                      className={isRecording ? 'btn-red' : 'btn-ghost'}
                      style={{ padding:'10px 0', borderRadius:10, fontSize:12, fontWeight:600, display:'flex', alignItems:'center', justifyContent:'center', gap:6, border: isRecording ? 'none' : undefined }}>
                      <Circle style={{width:14,height:14}} className={isRecording ? 'blink' : ''} />
                      {isRecording ? 'Stop Recording' : 'Record Video'}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Scan summary */}
            {analysisResult && (
              <div className="glass fade-up" style={{ padding:24, display:'flex', flexDirection:'column', gap:16 }}>
                <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between' }}>
                  <h3 style={{ fontSize:14, fontWeight:700, color:'#0f172a', display:'flex', alignItems:'center', gap:8 }}>
                    <BarChart2 style={{width:16,height:16,color:'#ea580c'}} /> Scan Report
                  </h3>
                  <span className="mono" style={{ fontSize:10, fontWeight:600, padding:'3px 8px', borderRadius:6, background: analysisResult.total_detections > 0 ? 'rgba(220,38,38,0.1)' : 'rgba(16,185,129,0.1)', color: analysisResult.total_detections > 0 ? '#dc2626' : '#059669', border:`1px solid ${analysisResult.total_detections > 0 ? 'rgba(220,38,38,0.2)' : 'rgba(16,185,129,0.2)'}` }}>
                    {analysisResult.total_detections > 0 ? '⚠ THREATS DETECTED' : '✓ CLEAR'}
                  </span>
                </div>
                
                <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:10 }}>
                  {[
                    { label:'Total Detections', val:analysisResult.total_detections, c: analysisResult.total_detections > 0 ? '#dc2626' : '#059669' },
                    { label:'Frames Scanned',   val:analysisResult.frames_processed, c:'#2563eb' },
                    { label:'Fire Entities',    val:analysisResult.alerts.filter(a=>a.detection==='fire').length, c:'#dc2626' },
                    { label:'Smoke Entities',   val:analysisResult.alerts.filter(a=>a.detection==='smoke').length, c:'#d97706' },
                  ].map(({ label, val, c }) => (
                    <div key={label} style={{ borderRadius:12, padding:'12px', textAlign:'center', background:'rgba(15,23,42,0.03)', border:'1px solid rgba(15,23,42,0.06)' }}>
                      <p className="mono" style={{ fontSize:9, color:'#64748b', fontWeight:600, letterSpacing:'0.1em', marginBottom:4 }}>{label.toUpperCase()}</p>
                      <p className="mono" style={{ fontSize:22, fontWeight:700, color:c, lineHeight:1 }}>{val}</p>
                    </div>
                  ))}
                </div>

                {analysisResult.total_detections > 0 && (
                  <div style={{ marginTop:8 }}>
                    <p className="mono" style={{ fontSize:10, color:'#64748b', fontWeight:600, letterSpacing:'0.1em', marginBottom:8 }}>THREAT TIMELINE</p>
                    <div style={{ position:'relative', height:32, borderRadius:8, background:'rgba(15,23,42,0.05)', overflow:'hidden', border:'1px solid rgba(15,23,42,0.08)' }}>
                      {analysisResult.alerts.map((a, i) => {
                        const maxT = Math.max(...analysisResult.alerts.map(x => x.timestamp_seconds));
                        const pct = (a.timestamp_seconds / (maxT || 1)) * 96;
                        return <div key={i} style={{ position:'absolute', top:4, width:4, height:24, borderRadius:2, left:`${pct}%`, background: a.detection === 'fire' ? '#dc2626' : '#ea580c', opacity: 0.4 + a.confidence * 0.6 }} title={`${a.detection} @${fmtSecs(a.timestamp_seconds)} ${confPct(a.confidence)}%`} />;
                      })}
                    </div>
                    <div style={{ display:'flex', justifyContent:'space-between', marginTop:6 }} className="mono">
                      <span style={{ fontSize:10, color:'#94a3b8' }}>0:00</span>
                      <span style={{ fontSize:10, color:'#94a3b8' }}>{fmtSecs(Math.max(...analysisResult.alerts.map(a=>a.timestamp_seconds)))}</span>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* ── RIGHT COLUMN: Activity & Tabs ── */}
          <div className="glass" style={{ display:'flex', flexDirection:'column', height: analysisResult ? 900 : 700, overflow:'hidden' }}>

            {/* Tab bar */}
            <div style={{ display:'flex', alignItems:'center', gap:6, padding:'12px 16px', borderBottom:'1px solid rgba(15,23,42,0.08)', flexWrap:'wrap', background:'rgba(255,255,255,0.4)' }}>
              {([
                { id:'alerts',   label:'Live Incident Stream', icon:<Bell style={{width:14,height:14}}/>,        badge:alerts.length },
                { id:'analysis', label:'Analysis Logs',        icon:<Target style={{width:14,height:14}}/>,      badge:analysisResult?.total_detections },
                { id:'chat',     label:'Guardian AI Assist',   icon:<MessageSquare style={{width:14,height:14}}/> },
              ] as const).map(tab => (
                <button key={tab.id} onClick={() => setActiveTab(tab.id)} className={`tab ${activeTab === tab.id ? 'on' : ''}`}>
                  {tab.icon} {tab.label}
                  {'badge' in tab && tab.badge !== undefined && tab.badge > 0 && (
                    <span className="mono" style={{ fontSize:10, padding:'2px 6px', borderRadius:6, background: activeTab === tab.id ? 'rgba(255,69,0,0.1)' : tab.id === 'alerts' && criticalCount > 0 ? 'rgba(220,38,38,0.1)' : 'rgba(15,23,42,0.06)', color: activeTab === tab.id ? '#ea580c' : tab.id === 'alerts' && criticalCount > 0 ? '#dc2626' : '#64748b' }}>
                      {tab.badge}
                    </span>
                  )}
                </button>
              ))}
              {activeTab === 'alerts' && (
                <button onClick={() => setAlerts([])} className="btn-ghost"
                  style={{ marginLeft:'auto', padding:'6px 12px', borderRadius:8, fontSize:12, fontWeight:600, display:'flex', alignItems:'center', gap:6 }}>
                  <Trash2 style={{width:13,height:13}} /> Clear Log
                </button>
              )}
            </div>

            {/* Content: Alerts */}
            {activeTab === 'alerts' && (
              <div className="scroll" style={{ flex:1, overflowY:'auto', padding:16, display:'flex', flexDirection:'column', gap:10 }}>
                {alerts.length === 0 ? (
                  <div style={{ height:'100%', display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', gap:12 }}>
                    <div style={{ padding:20, background:'rgba(16,185,129,0.1)', borderRadius:'50%' }}>
                      <Shield style={{ width:48, height:48, color:'#10b981' }} />
                    </div>
                    <p style={{ fontSize:15, fontWeight:600, color:'#0f172a' }}>Sector Secure</p>
                    <p className="mono" style={{ fontSize:11, color:'#64748b' }}>No active threats in the system log.</p>
                  </div>
                ) : alerts.map(alert => {
                  const s = sevStyle(alert.severity);
                  return (
                    <div key={alert.id} className="a-row fade-up" onClick={() => setSelectedAlert(selectedAlert?.id === alert.id ? null : alert)}
                      style={{ background:s.bg, border:`1px solid ${s.border}`, padding:16 }}>
                      <div style={{ display:'flex', gap:14, alignItems:'flex-start' }}>
                        <div style={{ width:36, height:36, borderRadius:10, background:s.bg, border:`1px solid ${s.border}`, color:s.text, display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
                          {typeIcon(alert.type, 'w-4 h-4')}
                        </div>
                        <div style={{ flex:1, minWidth:0 }}>
                          <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', gap:8 }}>
                            <p style={{ fontSize:13, fontWeight:700, color:'#0f172a', lineHeight:1.4 }}>{alert.message}</p>
                            <span className="mono" style={{ fontSize:10, color:'#64748b', flexShrink:0, fontWeight:600 }}>{alert.timestamp}</span>
                          </div>
                          <div style={{ display:'flex', alignItems:'center', gap:10, marginTop:8, flexWrap:'wrap' }}>
                            <span className="mono" style={{ fontSize:10, color:'#475569', background:'rgba(255,255,255,0.6)', padding:'2px 6px', borderRadius:4 }}>SRC: {alert.source}</span>
                            <span className="mono" style={{ fontSize:10, color:s.text, textTransform:'uppercase', letterSpacing:'0.1em', fontWeight:700 }}>{alert.severity}</span>
                            {alert.confidence !== undefined && (
                              <span className="mono" style={{ fontSize:10, fontWeight:600, padding:'2px 6px', borderRadius:4, background: alert.confidence > 0.5 ? 'rgba(220,38,38,0.1)' : alert.confidence > 0.3 ? 'rgba(217,119,6,0.1)' : 'rgba(15,23,42,0.06)', color: alert.confidence > 0.5 ? '#dc2626' : alert.confidence > 0.3 ? '#d97706' : '#64748b' }}>
                                {confPct(alert.confidence)}% CONFIDENCE
                              </span>
                            )}
                            {alert.timestampSeconds !== undefined && <span className="mono" style={{ fontSize:10, color:'#64748b' }}>T+{fmtSecs(alert.timestampSeconds)}</span>}
                            {alert.frameNumber !== undefined && <span className="mono" style={{ fontSize:10, color:'#64748b' }}>FR#{alert.frameNumber}</span>}
                          </div>
                          {alert.confidence !== undefined && (
                            <div style={{ display:'flex', alignItems:'center', gap:10, marginTop:10 }}>
                              <div style={{ flex:1, height:4, borderRadius:2, background:'rgba(15,23,42,0.08)', overflow:'hidden' }}>
                                <div className="conf-fill" style={{ height:'100%', borderRadius:2, width:`${confPct(alert.confidence)}%`, background: alert.type === 'fire' ? '#dc2626' : alert.type === 'smoke' ? '#ea580c' : '#2563eb' }} />
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                      
                      {/* Expanded View for Bounding Box */}
                      {selectedAlert?.id === alert.id && alert.bbox && (
                        <div className="fade-up" style={{ marginTop:14, paddingTop:14, borderTop:`1px solid ${s.border}` }}>
                          <p className="mono" style={{ fontSize:10, color:'#64748b', fontWeight:600, letterSpacing:'0.1em', marginBottom:10 }}>SPATIAL COORDINATES (BBOX)</p>
                          <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:8 }}>
                            {['X1','Y1','X2','Y2'].map((lbl, i) => (
                              <div key={lbl} style={{ borderRadius:8, padding:'8px', textAlign:'center', background:'rgba(255,255,255,0.6)', border:`1px solid ${s.border}` }}>
                                <p className="mono" style={{ fontSize:9, color:'#64748b', fontWeight:600 }}>{lbl}</p>
                                <p className="mono" style={{ fontSize:12, fontWeight:600, color:'#0f172a' }}>{alert.bbox![i].toFixed(1)}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Content: Analysis Detections */}
            {activeTab === 'analysis' && (
              <div className="scroll" style={{ flex:1, overflowY:'auto', padding:16 }}>
                {!analysisResult ? (
                  <div style={{ height:'100%', display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', gap:12 }}>
                    <div style={{ padding:20, background:'rgba(15,23,42,0.04)', borderRadius:'50%' }}>
                      <TrendingUp style={{ width:48, height:48, color:'#94a3b8' }} />
                    </div>
                    <p style={{ fontSize:15, fontWeight:600, color:'#0f172a' }}>Awaiting Scan Data</p>
                    <p className="mono" style={{ fontSize:11, color:'#64748b' }}>Run a threat analysis to view specific detections.</p>
                  </div>
                ) : analysisResult.total_detections === 0 ? (
                  <div style={{ height:'100%', display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', gap:12 }}>
                    <div style={{ padding:20, background:'rgba(16,185,129,0.1)', borderRadius:'50%' }}>
                      <CheckCircle style={{ width:48, height:48, color:'#10b981' }} />
                    </div>
                    <p style={{ fontSize:15, fontWeight:700, color:'#059669' }}>Analysis Clean</p>
                    <p className="mono" style={{ fontSize:11, color:'#64748b' }}>{analysisResult.frames_processed} frames scanned successfully.</p>
                  </div>
                ) : (
                  <div style={{ display:'flex', flexDirection:'column', gap:12 }}>
                    <div style={{ display:'flex', justifyContent:'space-between', padding:'0 4px 8px', borderBottom:'1px solid rgba(15,23,42,0.08)', marginBottom:4 }}>
                      <p className="mono" style={{ fontSize:11, color:'#64748b', fontWeight:600, letterSpacing:'0.05em' }}>{analysisResult.total_detections} DETECTIONS LOGGED</p>
                      <p className="mono" style={{ fontSize:11, color:'#475569', fontWeight:600 }}>{analysisResult.video_filename}</p>
                    </div>
                    {analysisResult.alerts.sort((a,b) => b.confidence - a.confidence).map((det, i) => (
                      <div key={i} className="fade-up" style={{ borderRadius:16, border:'1px solid', padding:16, background: det.detection === 'fire' ? 'rgba(220,38,38,0.04)' : 'rgba(234,88,12,0.04)', borderColor: det.detection === 'fire' ? 'rgba(220,38,38,0.2)' : 'rgba(234,88,12,0.2)', animationDelay:`${i*0.05}s` }}>
                        <div style={{ display:'flex', gap:16, alignItems:'flex-start' }}>
                          <div style={{ width:42, height:42, borderRadius:12, background: det.detection === 'fire' ? 'rgba(220,38,38,0.1)' : 'rgba(234,88,12,0.1)', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
                            {det.detection === 'fire' ? <Flame style={{width:20,height:20,color:'#dc2626'}} /> : <Activity style={{width:20,height:20,color:'#ea580c'}} />}
                          </div>
                          <div style={{ flex:1 }}>
                            <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom:8, flexWrap:'wrap' }}>
                              <span className="mono" style={{ fontSize:11, fontWeight:700, color: det.detection === 'fire' ? '#dc2626' : '#ea580c', textTransform:'uppercase', letterSpacing:'0.1em' }}>{det.detection} DETECTED</span>
                              <span className="mono" style={{ fontSize:10, fontWeight:600, padding:'2px 8px', borderRadius:6, background:'rgba(220,38,38,0.1)', color:'#dc2626' }}>{det.threat_level}</span>
                              <span className="mono" style={{ fontSize:10, color:'#64748b', fontWeight:600 }}>FRAME #{det.frame_number}</span>
                              <span className="mono" style={{ fontSize:10, color:'#64748b', fontWeight:600 }}>T+{fmtSecs(det.timestamp_seconds)}</span>
                            </div>
                            <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom:12 }}>
                              <div style={{ flex:1, height:6, borderRadius:3, background:'rgba(15,23,42,0.08)', overflow:'hidden' }}>
                                <div className="conf-fill" style={{ height:'100%', borderRadius:3, width:`${confPct(det.confidence)}%`, background: det.detection === 'fire' ? 'linear-gradient(90deg,#dc2626,#ef4444)' : 'linear-gradient(90deg,#ea580c,#f97316)' }} />
                              </div>
                              <span className="mono" style={{ fontSize:12, fontWeight:700, color: det.detection === 'fire' ? '#dc2626' : '#ea580c' }}>{confPct(det.confidence)}%</span>
                            </div>
                            <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:8 }}>
                              {['X1','Y1','X2','Y2'].map((lbl,idx) => (
                                <div key={lbl} style={{ borderRadius:8, padding:'6px', textAlign:'center', background:'rgba(255,255,255,0.7)' }}>
                                  <p className="mono" style={{ fontSize:9, color:'#64748b', fontWeight:600 }}>{lbl}</p>
                                  <p className="mono" style={{ fontSize:11, fontWeight:600, color:'#0f172a' }}>{det.bbox[idx].toFixed(0)}</p>
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Content: Chat */}
            {activeTab === 'chat' && (
              <>
                <div className="scroll" style={{ flex:1, overflowY:'auto', padding:20, display:'flex', flexDirection:'column', gap:16 }}>
                  {chatHistory.length === 0 && (
                    <div style={{ height:'100%', display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', gap:16 }}>
                      <div style={{ width:64, height:64, borderRadius:20, background:'linear-gradient(135deg,rgba(255,69,0,0.1),rgba(234,88,12,0.1))', border:'1px solid rgba(255,69,0,0.15)', display:'flex', alignItems:'center', justifyContent:'center' }}>
                        <Shield style={{ width:28, height:28, color:'#ea580c' }} />
                      </div>
                      <div style={{ textAlign:'center' }}>
                        <p style={{ fontSize:16, fontWeight:700, color:'#0f172a' }}>Guardian AI Copilot</p>
                        <p className="mono" style={{ fontSize:11, color:'#64748b', marginTop:6 }}>System logs, threat intel, and protocol assistance.</p>
                      </div>
                      <div style={{ display:'flex', flexDirection:'column', gap:10, width:'100%', maxWidth:400, marginTop:10 }}>
                        {['Summarize today\'s active threats','Explain confidence threshold parameters','Initiate emergency lockdown protocol'].map(q => (
                          <button key={q} onClick={() => setChatInput(q)} className="btn-ghost"
                            style={{ padding:'12px 16px', borderRadius:12, fontSize:13, fontWeight:600, display:'flex', alignItems:'center', gap:10, textAlign:'left', width:'100%' }}>
                            <ChevronRight style={{ width:16, height:16, color:'#ff4500', flexShrink:0 }} /> {q}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {chatHistory.map((msg, idx) => (
                    <div key={idx} className="fade-up" style={{ display:'flex', justifyContent: msg.role === 'user' ? 'flex-end' : 'flex-start', alignItems:'flex-end', gap:10 }}>
                      {msg.role === 'assistant' && (
                        <div style={{ width:32, height:32, borderRadius:10, flexShrink:0, display:'flex', alignItems:'center', justifyContent:'center', background:'linear-gradient(135deg,#ff4500,#ea580c)', boxShadow:'0 4px 10px rgba(255,69,0,0.2)' }}>
                          <Shield style={{ width:16, height:16, color:'white' }} />
                        </div>
                      )}
                      <div className={msg.role === 'user' ? 'bubble-user' : 'bubble-ai'} style={{ maxWidth:'80%', padding:'12px 18px', fontSize:14, lineHeight:1.6, fontWeight:500 }}>
                        {msg.content}
                      </div>
                    </div>
                  ))}
                  {isChatLoading && (
                    <div style={{ display:'flex', alignItems:'flex-end', gap:10 }}>
                      <div style={{ width:32, height:32, borderRadius:10, display:'flex', alignItems:'center', justifyContent:'center', background:'linear-gradient(135deg,#ff4500,#ea580c)', boxShadow:'0 4px 10px rgba(255,69,0,0.2)', flexShrink:0 }}>
                        <Shield style={{ width:16, height:16, color:'white' }} />
                      </div>
                      <div className="bubble-ai" style={{ padding:'14px 18px', display:'flex', gap:6 }}>
                        {[0,1,2].map(i => <div key={i} className="blink" style={{ width:8, height:8, borderRadius:'50%', background:'#ea580c', animationDelay:`${i*0.2}s` }} />)}
                      </div>
                    </div>
                  )}
                  <div ref={chatEndRef} />
                </div>
                
                {/* Chat Input Area */}
                <div style={{ padding:'16px', background:'rgba(255,255,255,0.6)', borderTop:'1px solid rgba(15,23,42,0.08)' }}>
                  <form onSubmit={handleChatSubmit} style={{ display:'flex', gap:10 }}>
                    <input type="text" value={chatInput} onChange={e => setChatInput(e.target.value)} placeholder="Type a command or ask Guardian AI..." className="inp" style={{ flex:1, padding:'14px 20px', fontSize:14 }} />
                    <button type="submit" disabled={isChatLoading || !chatInput.trim()} className="btn-fire"
                      style={{ padding:'0 24px', borderRadius:12, display:'flex', alignItems:'center', gap:8, fontSize:14, fontWeight:700 }}>
                      <Send style={{width:16,height:16}} />
                    </button>
                  </form>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      <canvas ref={canvasRef} style={{ display:'none' }} />
    </div>
  );
}