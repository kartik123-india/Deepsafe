import React, { useState, useEffect } from 'react';
import {
    BrowserRouter as Router,
    Routes,
    Route,
    Navigate,
    useLocation
} from 'react-router-dom';

import Login from './components/Login';
import Register from './components/Register';
import './App.css';

import {
    Chart as ChartJS,
    CategoryScale,
    LinearScale,
    BarElement,
    Title,
    Tooltip,
    Legend,
    ArcElement,
} from 'chart.js';

import { Bar, Doughnut } from 'react-chartjs-2';

// Register ChartJS components
ChartJS.register(
    CategoryScale,
    LinearScale,
    BarElement,
    Title,
    Tooltip,
    Legend,
    ArcElement
);


// ============================================================
// API CONFIGURATION
// ============================================================

const API_BASE_URL =
    window.location.hostname === 'localhost' &&
    window.location.port === '3000'
        ? 'http://localhost:8000'
        : '/api';


// ============================================================
// PROTECTED ROUTE
// ============================================================

const ProtectedRoute = ({ children, isAuthenticated }) => {
    const location = useLocation();

    if (!isAuthenticated) {
        return (
            <Navigate
                to="/login"
                state={{ from: location }}
                replace
            />
        );
    }

    return children;
};


// ============================================================
// DASHBOARD
// ============================================================

function Dashboard({ onLogout }) {

    const [selectedFile, setSelectedFile] = useState(null);
    const [previewUrl, setPreviewUrl] = useState(null);
    const [mediaType, setMediaType] = useState('image');

    const [isAnalyzing, setIsAnalyzing] = useState(false);
    const [results, setResults] = useState(null);
    const [error, setError] = useState(null);
    const [systemHealth, setSystemHealth] = useState(null);


    // ========================================================
    // HEALTH CHECK
    // ========================================================

    useEffect(() => {

        fetch(`${API_BASE_URL}/health`)
            .then((res) => {

                if (!res.ok) {
                    throw new Error('Health check failed');
                }

                return res.json();
            })
            .then((data) => {
                setSystemHealth(data);
            })
            .catch((err) => {

                console.error('Health check failed:', err);

                setSystemHealth({
                    overall_api_status: 'offline'
                });

            });

    }, []);


    // ========================================================
    // FILE UPLOAD
    // ========================================================

    const handleFileChange = (event) => {

        const file = event.target.files[0];

        if (!file) {
            return;
        }

        setSelectedFile(file);
        setResults(null);
        setError(null);


        const objectUrl = URL.createObjectURL(file);

        setPreviewUrl(objectUrl);


        if (file.type.startsWith('video/')) {

            setMediaType('video');

        } else if (file.type.startsWith('audio/')) {

            setMediaType('audio');

        } else {

            setMediaType('image');

        }

    };


    // ========================================================
    // DEMO VIDEO
    // ========================================================

    const handleDemoVideo = () => {

        fetch('/demo_video.mp4')
            .then((res) => {

                if (!res.ok) {
                    throw new Error('Demo video not found');
                }

                return res.blob();

            })
            .then((blob) => {

                const file = new File(
                    [blob],
                    'demo_video.mp4',
                    {
                        type: 'video/mp4'
                    }
                );

                setSelectedFile(file);
                setPreviewUrl('/demo_video.mp4');
                setMediaType('video');
                setResults(null);
                setError(null);

            })
            .catch((err) => {

                console.error(err);

                setError(
                    'Failed to load demo video'
                );

            });

    };


    // ========================================================
    // DEMO AUDIO
    // ========================================================

    const handleDemoAudio = () => {

        fetch('/demo_audio.wav')
            .then((res) => {

                if (!res.ok) {
                    throw new Error('Demo audio not found');
                }

                return res.blob();

            })
            .then((blob) => {

                const file = new File(
                    [blob],
                    'demo_audio.wav',
                    {
                        type: 'audio/wav'
                    }
                );

                setSelectedFile(file);
                setPreviewUrl('/demo_audio.wav');
                setMediaType('audio');
                setResults(null);
                setError(null);

            })
            .catch((err) => {

                console.error(err);

                setError(
                    'Failed to load demo audio'
                );

            });

    };


    // ========================================================
    // ANALYZE FILE
    // ========================================================

    const handleAnalyze = async () => {

        if (!selectedFile) {
            return;
        }

        setIsAnalyzing(true);
        setError(null);
        setResults(null);


        const formData = new FormData();

        formData.append(
            'file',
            selectedFile
        );

        formData.append(
            'media_type',
            mediaType
        );


        try {

            const response = await fetch(
                `${API_BASE_URL}/detect`,
                {
                    method: 'POST',
                    body: formData,
                }
            );


            if (!response.ok) {

                let errorMessage =
                    'Analysis failed';

                try {

                    const errorData =
                        await response.json();

                    errorMessage =
                        errorData.detail ||
                        errorMessage;

                } catch (jsonError) {

                    console.error(
                        'Could not parse error response:',
                        jsonError
                    );

                }

                throw new Error(
                    errorMessage
                );

            }


            const data =
                await response.json();

            setResults(data);


        } catch (err) {

            console.error(
                'Analysis error:',
                err
            );

            setError(
                err.message ||
                'Analysis failed'
            );

        } finally {

            setIsAnalyzing(false);

        }

    };


    // ========================================================
    // HEALTH STATUS
    // ========================================================

    const renderHealthStatus = () => {

        if (!systemHealth) {

            return (
                <span className="text-secondary">
                    Checking system...
                </span>
            );

        }


        const status =
            systemHealth.overall_api_status ||
            systemHealth.status ||
            'Unknown';


        const isHealthy =
            status.toLowerCase() === 'healthy';


        const color =
            isHealthy
                ? 'var(--success)'
                : 'var(--danger)';


        return (

            <div
                style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem'
                }}
            >

                <span
                    style={{
                        width: '8px',
                        height: '8px',
                        borderRadius: '50%',
                        backgroundColor: color,
                        boxShadow:
                            `0 0 8px ${color}`
                    }}
                />

                <span
                    style={{
                        color: color,
                        fontWeight: 600,
                        fontSize: '0.875rem'
                    }}
                >
                    {String(status).toUpperCase()}
                </span>

            </div>

        );

    };


    // ========================================================
    // RESULTS
    // ========================================================

    const renderResults = () => {

        if (!results) {
            return null;
        }


        const probability =
            Number(
                results.deepfake_probability || 0
            );


        const isFake =
            Boolean(
                results.is_likely_deepfake
            );


        const confidence =
            (probability * 100).toFixed(1);


        const verdictColor =
            isFake
                ? 'var(--danger)'
                : 'var(--success)';


        const verdictText =
            isFake
                ? 'FAKE'
                : 'REAL';


        // ====================================================
        // BAR CHART
        // ====================================================

        const modelResults =
            results.model_results || {};


        const barData = {

            labels:
                Object.keys(
                    modelResults
                ),

            datasets: [

                {

                    label:
                        'Fake Probability',

                    data:
                        Object.values(
                            modelResults
                        ).map(
                            (r) =>
                                r &&
                                r.probability
                                    ? r.probability * 100
                                    : 0
                        ),

                    backgroundColor:
                        'rgba(59, 130, 246, 0.6)',

                    borderColor:
                        'rgba(59, 130, 246, 1)',

                    borderWidth: 1,

                    borderRadius: 4,

                },

            ],

        };


        // ====================================================
        // DOUGHNUT CHART
        // ====================================================

        const fakePercentage =
            probability * 100;


        const realPercentage =
            100 - fakePercentage;


        const doughnutData = {

            labels: [
                'Real',
                'Fake'
            ],

            datasets: [

                {

                    data: [
                        realPercentage,
                        fakePercentage
                    ],

                    backgroundColor: [
                        'rgba(16, 185, 129, 0.6)',
                        'rgba(239, 68, 68, 0.6)'
                    ],

                    borderColor: [
                        'rgba(16, 185, 129, 1)',
                        'rgba(239, 68, 68, 1)'
                    ],

                    borderWidth: 1,

                },

            ],

        };


        return (

            <div
                className="animate-fade-in"
                style={{
                    marginTop: '2rem'
                }}
            >

                {/* ==========================================
                    VERDICT
                =========================================== */}

                <div
                    className="card"
                    style={{
                        textAlign: 'center',
                        marginBottom: '2rem',
                        borderTop:
                            `4px solid ${verdictColor}`
                    }}
                >

                    <h2
                        style={{
                            fontSize: '1.5rem',
                            marginBottom: '0.5rem'
                        }}
                    >
                        Analysis Verdict
                    </h2>


                    <div
                        style={{
                            fontSize: '3rem',
                            fontWeight: '800',
                            color: verdictColor,
                            textShadow:
                                `0 0 20px ${verdictColor}40`
                        }}
                    >
                        {verdictText}
                    </div>


                    <p
                        style={{
                            color:
                                'var(--text-secondary)',
                            fontSize: '1.1rem'
                        }}
                    >

                        Confidence:

                        {' '}

                        <strong
                            style={{
                                color:
                                    'var(--text-primary)'
                            }}
                        >
                            {confidence}%
                        </strong>

                    </p>

                </div>


                {/* ==========================================
                    CHARTS
                =========================================== */}

                <div
                    style={{
                        display: 'grid',
                        gridTemplateColumns:
                            'repeat(auto-fit, minmax(300px, 1fr))',
                        gap: '1.5rem'
                    }}
                >

                    {/* DOUGHNUT */}

                    <div className="card">

                        <h3
                            style={{
                                marginBottom: '1rem',
                                borderBottom:
                                    '1px solid rgba(255,255,255,0.1)',
                                paddingBottom: '0.5rem'
                            }}
                        >
                            Ensemble Score
                        </h3>


                        <div
                            style={{
                                height: '250px',
                                display: 'flex',
                                justifyContent: 'center'
                            }}
                        >

                            <Doughnut
                                data={doughnutData}
                                options={{
                                    maintainAspectRatio: false,
                                    plugins: {
                                        legend: {
                                            position: 'bottom',
                                            labels: {
                                                color: '#94a3b8'
                                            }
                                        }
                                    }
                                }}
                            />

                        </div>

                    </div>


                    {/* BAR */}

                    <div className="card">

                        <h3
                            style={{
                                marginBottom: '1rem',
                                borderBottom:
                                    '1px solid rgba(255,255,255,0.1)',
                                paddingBottom: '0.5rem'
                            }}
                        >
                            Individual Model Scores
                        </h3>


                        <div
                            style={{
                                height: '250px'
                            }}
                        >

                            <Bar
                                data={barData}
                                options={{
                                    maintainAspectRatio: false,

                                    scales: {

                                        y: {
                                            beginAtZero: true,
                                            max: 100,
                                            grid: {
                                                color:
                                                    'rgba(255,255,255,0.05)'
                                            },
                                            ticks: {
                                                color:
                                                    '#94a3b8'
                                            }
                                        },

                                        x: {
                                            grid: {
                                                display: false
                                            },
                                            ticks: {
                                                color:
                                                    '#94a3b8'
                                            }
                                        }

                                    },

                                    plugins: {
                                        legend: {
                                            display: false
                                        }
                                    }

                                }}
                            />

                        </div>

                    </div>

                </div>

            </div>

        );

    };


    // ========================================================
    // DASHBOARD UI
    // ========================================================

    return (

        <div className="App">

            {/* HEADER */}

            <header
                style={{
                    padding: '1.5rem 2rem',
                    borderBottom:
                        '1px solid rgba(255,255,255,0.05)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    background:
                        'rgba(15, 23, 42, 0.8)',
                    backdropFilter:
                        'blur(10px)',
                    position: 'sticky',
                    top: 0,
                    zIndex: 100
                }}
            >

                <div
                    style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '1rem'
                    }}
                >

                    <div
                        style={{
                            width: '40px',
                            height: '40px',
                            background:
                                'linear-gradient(135deg, var(--accent-primary), var(--accent-secondary))',
                            borderRadius: '8px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontWeight: 'bold',
                            fontSize: '1.2rem'
                        }}
                    >
                        DS
                    </div>


                    <h1
                        style={{
                            fontSize: '1.5rem',
                            fontWeight: '700',
                            letterSpacing:
                                '-0.025em'
                        }}
                    >
                        DeepSafe
                    </h1>

                </div>


                <div
                    style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '1.5rem'
                    }}
                >

                    {renderHealthStatus()}


                    <button
                        onClick={onLogout}
                        className="btn btn-secondary"
                        style={{
                            padding:
                                '0.5rem 1rem',
                            fontSize:
                                '0.9rem'
                        }}
                    >
                        Logout
                    </button>

                </div>

            </header>


            {/* MAIN */}

            <main className="container">

                {/* HERO */}

                <div
                    style={{
                        textAlign: 'center',
                        marginBottom: '3rem',
                        paddingTop: '2rem'
                    }}
                >

                    <h2
                        className="text-gradient"
                        style={{
                            fontSize: '3rem',
                            fontWeight: '800',
                            marginBottom: '1rem',
                            lineHeight: 1.2
                        }}
                    >
                        Detect Deepfakes with
                        <br />
                        Enterprise Precision
                    </h2>


                    <p
                        style={{
                            color:
                                'var(--text-secondary)',
                            fontSize: '1.25rem',
                            maxWidth: '600px',
                            margin: '0 auto'
                        }}
                    >
                        Upload your media to analyze it
                        against our multi-model
                        ensemble engine.
                    </p>

                </div>


                {/* UPLOAD */}

                <div
                    className="card"
                    style={{
                        maxWidth: '800px',
                        margin: '0 auto',
                        padding: '3rem',
                        borderStyle: 'dashed',
                        borderWidth: '2px',
                        borderColor:
                            'rgba(255,255,255,0.1)',
                        backgroundColor:
                            'rgba(30, 41, 59, 0.5)'
                    }}
                >

                    <input
                        type="file"
                        id="file-upload"
                        style={{
                            display: 'none'
                        }}
                        onChange={
                            handleFileChange
                        }
                        accept="image/*,video/*,audio/*"
                    />


                    <label
                        htmlFor="file-upload"
                        style={{
                            display: 'flex',
                            flexDirection:
                                'column',
                            alignItems: 'center',
                            cursor: 'pointer'
                        }}
                    >

                        <div
                            style={{
                                width: '64px',
                                height: '64px',
                                borderRadius: '50%',
                                backgroundColor:
                                    'rgba(59, 130, 246, 0.1)',
                                display: 'flex',
                                alignItems:
                                    'center',
                                justifyContent:
                                    'center',
                                marginBottom:
                                    '1.5rem',
                                color:
                                    'var(--accent-primary)'
                            }}
                        >

                            <svg
                                width="32"
                                height="32"
                                fill="none"
                                stroke="currentColor"
                                viewBox="0 0 24 24"
                            >

                                <path
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    strokeWidth="2"
                                    d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
                                />

                            </svg>

                        </div>


                        <span
                            style={{
                                fontSize: '1.25rem',
                                fontWeight: '600',
                                marginBottom:
                                    '0.5rem'
                            }}
                        >
                            {selectedFile
                                ? selectedFile.name
                                : 'Click to Upload or Drag & Drop'}
                        </span>


                        <span
                            style={{
                                color:
                                    'var(--text-secondary)'
                            }}
                        >
                            Supported formats:
                            JPG, PNG, MP4, AVI, WAV
                        </span>

                    </label>

                </div>


                {/* PREVIEW */}

                {previewUrl && (

                    <div
                        className="animate-fade-in"
                        style={{
                            marginTop: '2rem',
                            maxWidth: '800px',
                            margin:
                                '2rem auto 0'
                        }}
                    >

                        <div
                            className="card"
                            style={{
                                overflow: 'hidden',
                                padding: 0
                            }}
                        >

                            <div
                                style={{
                                    position:
                                        'relative',
                                    width: '100%',
                                    height: '400px',
                                    backgroundColor:
                                        '#000'
                                }}
                            >

                                {mediaType === 'video' ? (

                                    <video
                                        src={previewUrl}
                                        controls
                                        style={{
                                            width: '100%',
                                            height: '100%',
                                            objectFit:
                                                'contain'
                                        }}
                                    />

                                ) : mediaType === 'audio' ? (

                                    <div
                                        style={{
                                            height: '100%',
                                            display: 'flex',
                                            alignItems:
                                                'center',
                                            justifyContent:
                                                'center'
                                        }}
                                    >

                                        <audio
                                            src={previewUrl}
                                            controls
                                        />

                                    </div>

                                ) : (

                                    <img
                                        src={previewUrl}
                                        alt="Preview"
                                        style={{
                                            width: '100%',
                                            height: '100%',
                                            objectFit:
                                                'contain'
                                        }}
                                    />

                                )}

                            </div>


                            <div
                                style={{
                                    padding:
                                        '1.5rem',
                                    display: 'flex',
                                    justifyContent:
                                        'space-between',
                                    alignItems:
                                        'center',
                                    backgroundColor:
                                        'var(--bg-secondary)',
                                    gap: '1rem',
                                    flexWrap:
                                        'wrap'
                                }}
                            >

                                <div>

                                    <h3
                                        style={{
                                            fontSize:
                                                '1.1rem',
                                            fontWeight:
                                                '600'
                                        }}
                                    >
                                        Ready to Analyze
                                    </h3>


                                    <p
                                        style={{
                                            color:
                                                'var(--text-secondary)',
                                            fontSize:
                                                '0.9rem'
                                        }}
                                    >

                                        {selectedFile.size >
                                        1024 * 1024

                                            ? `${(
                                                selectedFile.size /
                                                (1024 * 1024)
                                            ).toFixed(2)} MB`

                                            : `${(
                                                selectedFile.size /
                                                1024
                                            ).toFixed(2)} KB`

                                        }

                                    </p>

                                </div>


                                <div
                                    style={{
                                        display:
                                            'flex',
                                        gap:
                                            '0.5rem',
                                        flexWrap:
                                            'wrap'
                                    }}
                                >

                                    <button
                                        onClick={
                                            handleDemoVideo
                                        }
                                        className="btn btn-secondary"
                                    >
                                        🎬 Demo Video
                                    </button>


                                    <button
                                        onClick={
                                            handleDemoAudio
                                        }
                                        className="btn btn-secondary"
                                    >
                                        🎵 Demo Audio
                                    </button>


                                    <button
                                        className="btn btn-primary"
                                        onClick={
                                            handleAnalyze
                                        }
                                        disabled={
                                            isAnalyzing
                                        }
                                        style={{
                                            opacity:
                                                isAnalyzing
                                                    ? 0.7
                                                    : 1,
                                            minWidth:
                                                '150px'
                                        }}
                                    >

                                        {isAnalyzing
                                            ? 'Processing...'
                                            : 'Run DeepSafe'}

                                    </button>

                                </div>

                            </div>

                        </div>

                    </div>

                )}


                {/* ERROR */}

                {error && (

                    <div
                        className="animate-fade-in"
                        style={{
                            maxWidth: '800px',
                            margin:
                                '2rem auto 0',
                            padding: '1rem',
                            borderRadius:
                                'var(--radius-md)',
                            backgroundColor:
                                'rgba(239, 68, 68, 0.1)',
                            border:
                                '1px solid rgba(239, 68, 68, 0.2)',
                            color:
                                'var(--danger)',
                            display: 'flex',
                            alignItems:
                                'center',
                            gap: '0.75rem'
                        }}
                    >
                        {error}
                    </div>

                )}


                {/* RESULTS */}

                <div
                    style={{
                        maxWidth: '800px',
                        margin: '0 auto'
                    }}
                >
                    {renderResults()}
                </div>

            </main>


            {/* FOOTER */}

            <footer
                style={{
                    textAlign: 'center',
                    padding: '3rem 0',
                    color:
                        'var(--text-secondary)',
                    fontSize: '0.9rem',
                    marginTop: '4rem',
                    borderTop:
                        '1px solid rgba(255,255,255,0.05)'
                }}
            >

                <p>
                    &copy; {new Date().getFullYear()}
                    {' '}
                    DeepSafe Platform.
                    Open Source & Enterprise Ready.
                </p>

            </footer>

        </div>

    );

}


// ============================================================
// MAIN APP
// ============================================================

function App() {

    const [
        isAuthenticated,
        setIsAuthenticated
    ] = useState(() => {

        return (
            localStorage.getItem('token') !== null
        );

    });


    const handleLogin = (token) => {

        localStorage.setItem(
            'token',
            token
        );

        setIsAuthenticated(true);

    };


    const handleLogout = () => {

        localStorage.clear();

        setIsAuthenticated(false);

    };


    return (

        <Router>

            <Routes>

                <Route
                    path="/login"
                    element={
                        <Login
                            onLogin={
                                handleLogin
                            }
                        />
                    }
                />


                <Route
                    path="/register"
                    element={
                        <Register
                            onLogin={
                                handleLogin
                            }
                        />
                    }
                />


                <Route
                    path="/"
                    element={

                        <ProtectedRoute
                            isAuthenticated={
                                isAuthenticated
                            }
                        >

                            <Dashboard
                                onLogout={
                                    handleLogout
                                }
                            />

                        </ProtectedRoute>

                    }
                />

            </Routes>

        </Router>

    );

}


export default App;