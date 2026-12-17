import React, { useEffect, useRef, useState } from 'react'
import io from "socket.io-client";
import { Badge, IconButton, TextField } from '@mui/material';
import { Button } from '@mui/material';
import VideocamIcon from '@mui/icons-material/Videocam';
import VideocamOffIcon from '@mui/icons-material/VideocamOff'
import styles from "../styles/videoComponent.module.css";
import CallEndIcon from '@mui/icons-material/CallEnd'
import MicIcon from '@mui/icons-material/Mic'
import MicOffIcon from '@mui/icons-material/MicOff'
import ScreenShareIcon from '@mui/icons-material/ScreenShare';
import StopScreenShareIcon from '@mui/icons-material/StopScreenShare'
import ChatIcon from '@mui/icons-material/Chat'
import SmartToyIcon from '@mui/icons-material/SmartToy'
import CircularProgress from '@mui/material/CircularProgress'
import server from '../environment';

const server_url = server;

var connections = {};

const peerConfigConnections = {
    "iceServers": [
        { "urls": "stun:stun.l.google.com:19302" }
    ]
}

// Small helper component so each peer's <video> reliably re-attaches
// its srcObject whenever the stream prop changes (fixes stale ref issue)
function VideoTile({ video }) {
    const videoRef = useRef();

    useEffect(() => {
        if (videoRef.current && video.stream) {
            videoRef.current.srcObject = video.stream;
        }
    }, [video.stream]);

    return (
        <video
            data-socket={video.socketId}
            ref={videoRef}
            autoPlay
            playsInline
        >
        </video>
    );
}

export default function VideoMeetComponent() {

    var socketRef = useRef();
    let socketIdRef = useRef();

    let localVideoref = useRef();

    let [videoAvailable, setVideoAvailable] = useState(true);

    let [audioAvailable, setAudioAvailable] = useState(true);

    let [video, setVideo] = useState([]);

    let [audio, setAudio] = useState();

    let [screen, setScreen] = useState();

    let [activeTab, setActiveTab] = useState(null); // null | 'chat' | 'ai'

    let [screenAvailable, setScreenAvailable] = useState();

    let [messages, setMessages] = useState([])

    let [message, setMessage] = useState("");

    let [newMessages, setNewMessages] = useState(3);

    let [askForUsername, setAskForUsername] = useState(true);

    let [username, setUsername] = useState("");
    let [aiMessages, setAiMessages] = useState([]); // [{ role: "user" | "assistant", text }]
    let [aiInput, setAiInput] = useState("");
    let [aiLoading, setAiLoading] = useState(false);
    let [aiError, setAiError] = useState("");
    let [summaryText, setSummaryText] = useState("");
    let [summaryLoading, setSummaryLoading] = useState(false);
    let [transcriptMessages, setTranscriptMessages] = useState([]); // spoken words: [{ sender, data }]
    let [transcriptSupported, setTranscriptSupported] = useState(true);
    let recognitionRef = useRef(null);
    let stopRecognitionRef = useRef(false); // set true on end-call so it doesn't auto-restart

    const videoRef = useRef([])

    let [videos, setVideos] = useState([])



    useEffect(() => {
        console.log("HELLO")
        getPermissions();

    })

    let getDislayMedia = () => {
        if (screen) {
            if (navigator.mediaDevices.getDisplayMedia) {
                navigator.mediaDevices.getDisplayMedia({ video: true, audio: true })
                    .then(getDislayMediaSuccess)
                    .then((stream) => { })
                    .catch((e) => console.log(e))
            }
        }
    }

    const getPermissions = async () => {
        try {
            const videoPermission = await navigator.mediaDevices.getUserMedia({ video: true });
            if (videoPermission) {
                setVideoAvailable(true);
                console.log('Video permission granted');
            } else {
                setVideoAvailable(false);
                console.log('Video permission denied');
            }

            const audioPermission = await navigator.mediaDevices.getUserMedia({ audio: true });
            if (audioPermission) {
                setAudioAvailable(true);
                console.log('Audio permission granted');
            } else {
                setAudioAvailable(false);
                console.log('Audio permission denied');
            }

            if (navigator.mediaDevices.getDisplayMedia) {
                setScreenAvailable(true);
            } else {
                setScreenAvailable(false);
            }

            if (videoAvailable || audioAvailable) {
                const userMediaStream = await navigator.mediaDevices.getUserMedia({ video: videoAvailable, audio: audioAvailable });
                if (userMediaStream) {
                    window.localStream = userMediaStream;
                    if (localVideoref.current) {
                        localVideoref.current.srcObject = userMediaStream;
                    }
                }
            }
        } catch (error) {
            console.log(error);
        }
    };

    useEffect(() => {
        if (video !== undefined && audio !== undefined) {
            getUserMedia();
            console.log("SET STATE HAS ", video, audio);

        }


    }, [video, audio])
    let getMedia = () => {
        setVideo(videoAvailable);
        setAudio(audioAvailable);
        connectToSocketServer();

    }




    let getUserMediaSuccess = (stream) => {
        try {
            window.localStream.getTracks().forEach(track => track.stop())
        } catch (e) { console.log(e) }

        window.localStream = stream
        localVideoref.current.srcObject = stream

        for (let id in connections) {
            if (id === socketIdRef.current) continue

            window.localStream.getTracks().forEach(track => {
                connections[id].addTrack(track, window.localStream)
            })

            connections[id].createOffer().then((description) => {
                console.log(description)
                connections[id].setLocalDescription(description)
                    .then(() => {
                        socketRef.current.emit('signal', id, JSON.stringify({ 'sdp': connections[id].localDescription }))
                    })
                    .catch(e => console.log(e))
            })
        }

        stream.getTracks().forEach(track => track.onended = () => {
            setVideo(false);
            setAudio(false);

            try {
                let tracks = localVideoref.current.srcObject.getTracks()
                tracks.forEach(track => track.stop())
            } catch (e) { console.log(e) }

            let blackSilence = (...args) => new MediaStream([black(...args), silence()])
            window.localStream = blackSilence()
            localVideoref.current.srcObject = window.localStream

            for (let id in connections) {
                window.localStream.getTracks().forEach(track => {
                    connections[id].addTrack(track, window.localStream)
                })

                connections[id].createOffer().then((description) => {
                    connections[id].setLocalDescription(description)
                        .then(() => {
                            socketRef.current.emit('signal', id, JSON.stringify({ 'sdp': connections[id].localDescription }))
                        })
                        .catch(e => console.log(e))
                })
            }
        })
    }

    let getUserMedia = () => {
        if ((video && videoAvailable) || (audio && audioAvailable)) {
            navigator.mediaDevices.getUserMedia({ video: video, audio: audio })
                .then(getUserMediaSuccess)
                .then((stream) => { })
                .catch((e) => console.log(e))
        } else {
            try {
                let tracks = localVideoref.current.srcObject.getTracks()
                tracks.forEach(track => track.stop())
            } catch (e) { }
        }
    }





    let getDislayMediaSuccess = (stream) => {
        console.log("HERE")
        try {
            window.localStream.getTracks().forEach(track => track.stop())
        } catch (e) { console.log(e) }

        // Ab window.localStream mein camera stream ki jagah screen-sharing stream aa jaati hai.
        window.localStream = stream
        localVideoref.current.srcObject = stream

        for (let id in connections) {
            if (id === socketIdRef.current) continue

            window.localStream.getTracks().forEach(track => {
                connections[id].addTrack(track, window.localStream)
            })

            connections[id].createOffer().then((description) => {
                connections[id].setLocalDescription(description)
                    .then(() => {
                        socketRef.current.emit('signal', id, JSON.stringify({ 'sdp': connections[id].localDescription }))
                    })
                    .catch(e => console.log(e))
            })
        }

        stream.getTracks().forEach(track => track.onended = () => {
            setScreen(false)

            try {
                let tracks = localVideoref.current.srcObject.getTracks()
                tracks.forEach(track => track.stop())
            } catch (e) { console.log(e) }

            let blackSilence = (...args) => new MediaStream([black(...args), silence()])
            window.localStream = blackSilence()
            localVideoref.current.srcObject = window.localStream

            getUserMedia()

        })
    }

    let gotMessageFromServer = (fromId, message) => {
        var signal = JSON.parse(message)

        if (fromId !== socketIdRef.current) {
            if (signal.sdp) {
                connections[fromId].setRemoteDescription(new RTCSessionDescription(signal.sdp)).then(() => {
                    if (signal.sdp.type === 'offer') {
                        connections[fromId].createAnswer().then((description) => {
                            connections[fromId].setLocalDescription(description).then(() => {
                                socketRef.current.emit('signal', fromId, JSON.stringify({ 'sdp': connections[fromId].localDescription }))
                            }).catch(e => console.log(e))
                        }).catch(e => console.log(e))
                    }
                }).catch(e => console.log(e))
            }

            if (signal.ice) {
                connections[fromId].addIceCandidate(new RTCIceCandidate(signal.ice)).catch(e => console.log(e))
            }
        }
    }




    let connectToSocketServer = () => {
        socketRef.current = io.connect(server_url, { secure: false })

        socketRef.current.on('signal', gotMessageFromServer)

        socketRef.current.on('connect', () => {
            socketRef.current.emit('join-call', window.location.href)
            socketIdRef.current = socketRef.current.id

            socketRef.current.on('chat-message', addMessage)
            // Frontend listens for incoming chat messages. Whenever the backend sends a chat-message event, addMessage() executes.
            socketRef.current.on('speech-transcript', addTranscript)

            socketRef.current.on('user-left', (id) => {
                setVideos((videos) => videos.filter((video) => video.socketId !== id))
            })

            socketRef.current.on('user-joined', (id, clients) => {
                clients.forEach((socketListId) => {

                    connections[socketListId] = new RTCPeerConnection(peerConfigConnections)
                    // Wait for their ice candidate       
                    connections[socketListId].onicecandidate = function (event) {
                        if (event.candidate != null) {
                            socketRef.current.emit('signal', socketListId, JSON.stringify({ 'ice': event.candidate }))
                        }
                    }

                    // Wait for their video stream
                    connections[socketListId].ontrack = (event) => {
                        console.log("BEFORE:", videoRef.current);
                        console.log("FINDING ID: ", socketListId);

                        let videoExists = videoRef.current.find(video => video.socketId === socketListId);

                        if (videoExists) {
                            console.log("FOUND EXISTING");

                            // Update the stream of the existing video
                            setVideos(videos => {
                                const updatedVideos = videos.map(video =>
                                    video.socketId === socketListId ? { ...video, stream: event.streams[0] } : video
                                );
                                videoRef.current = updatedVideos;
                                return updatedVideos;
                            });
                        } else {
                            // Create a new video
                            console.log("CREATING NEW");
                            let newVideo = {
                                socketId: socketListId,
                                stream: event.streams[0],
                                autoplay: true,
                                playsinline: true
                            };

                            setVideos(videos => {
                                const updatedVideos = [...videos, newVideo];
                                videoRef.current = updatedVideos;
                                return updatedVideos;
                            });
                        }
                    };


                    // Add the local video stream
                    if (window.localStream !== undefined && window.localStream !== null) {
                        window.localStream.getTracks().forEach(track => {
                            connections[socketListId].addTrack(track, window.localStream)
                        })
                    } else {
                        let blackSilence = (...args) => new MediaStream([black(...args), silence()])
                        window.localStream = blackSilence()
                        window.localStream.getTracks().forEach(track => {
                            connections[socketListId].addTrack(track, window.localStream)
                        })
                    }
                })

                if (id === socketIdRef.current) {
                    for (let id2 in connections) {
                        if (id2 === socketIdRef.current) continue

                        try {
                            window.localStream.getTracks().forEach(track => {
                                connections[id2].addTrack(track, window.localStream)
                            })
                        } catch (e) { }

                        connections[id2].createOffer().then((description) => {
                            connections[id2].setLocalDescription(description)
                                .then(() => {
                                    socketRef.current.emit('signal', id2, JSON.stringify({ 'sdp': connections[id2].localDescription }))
                                })
                                .catch(e => console.log(e))
                        })
                    }
                }
            })
        })
    }

    let silence = () => {
        let ctx = new AudioContext()
        let oscillator = ctx.createOscillator()
        let dst = oscillator.connect(ctx.createMediaStreamDestination())
        oscillator.start()
        ctx.resume()
        return Object.assign(dst.stream.getAudioTracks()[0], { enabled: false })
    }
    let black = ({ width = 640, height = 480 } = {}) => {
        let canvas = Object.assign(document.createElement("canvas"), { width, height })
        canvas.getContext('2d').fillRect(0, 0, width, height)
        let stream = canvas.captureStream()
        return Object.assign(stream.getVideoTracks()[0], { enabled: false })
    }

    let handleVideo = () => {
        setVideo(!video);
        // getUserMedia();
    }
    let handleAudio = () => {
        setAudio(!audio)
        // getUserMedia();
    }

    useEffect(() => {
        if (screen !== undefined) {
            getDislayMedia();
        }
    }, [screen])
    let handleScreen = () => {
        setScreen(!screen);
    }

    let handleEndCall = () => {
        try {
            let tracks = localVideoref.current.srcObject.getTracks()
            tracks.forEach(track => track.stop())
        } catch (e) { }
        stopSpeechRecognition();
        window.location.href = "/"
    }

    let openChatTab = () => {
        setActiveTab((prev) => (prev === 'chat' ? null : 'chat'));
        setNewMessages(0);
    }
    let openAiTab = () => {
        setActiveTab((prev) => (prev === 'ai' ? null : 'ai'));
        setAiError("");
    }
    let handleMessage = (e) => {
        setMessage(e.target.value);
    }

    const addMessage = (data, sender, socketIdSender) => {
//setMessages() received message ko React state mein add karta hai.
        setMessages((prevMessages) => [
            ...prevMessages,
            { sender: sender, data: data }
        ]);
        // It adds the newly received message to React state without removing previous messages.

        // // Agar message kisi doosre user ne bheja hai, toh unread message counter increase hota hai.
        if (socketIdSender !== socketIdRef.current) {
            setNewMessages((prevNewMessages) => prevNewMessages + 1);
        }
    };

    const addTranscript = (data, sender) => {
        setTranscriptMessages((prev) => [...prev, { sender, data }]);
    };

    // Continuously converts this participant's own mic audio to text using
    // the browser's built-in Web Speech API (free, no external service),
    // and broadcasts each finished sentence to the room over the socket so
    // everyone's spoken words can later be summarized together.
    let startSpeechRecognition = () => {
        const SpeechRecognitionApi = window.SpeechRecognition || window.webkitSpeechRecognition;

        if (!SpeechRecognitionApi) {
            setTranscriptSupported(false);
            return;
        }

        stopRecognitionRef.current = false;

        const recognition = new SpeechRecognitionApi();
        recognition.continuous = true; 
        // allows continuous recognition.
        recognition.interimResults = false;
        recognition.lang = 'en-US';

        recognition.onresult = (event) => {
            for (let i = event.resultIndex; i < event.results.length; i++) {
                if (event.results[i].isFinal) {
                    const spokenText = event.results[i][0].transcript.trim();
                    if (spokenText && socketRef.current) {
                        socketRef.current.emit('speech-transcript', spokenText, username);
                        // jo jo bola gaya wo socket io ko bheja jaa raha hain
                        // backend receives text not the actual audio
                    }
                }
            }
        };

        recognition.onerror = (event) => {
            console.log("Speech recognition error:", event.error);
        };

        // Chrome auto-stops recognition after a period of silence; restart
        // it so transcription stays on for the whole call.
        recognition.onend = () => {
            if (!stopRecognitionRef.current) {
                try {
                    recognition.start();
                } catch (e) { }
            }
        };

        recognitionRef.current = recognition;

        try {
            recognition.start();
        } catch (e) {
            console.log(e);
        }
    };

    let stopSpeechRecognition = () => {
        stopRecognitionRef.current = true;
        try {
            recognitionRef.current && recognitionRef.current.stop();
        } catch (e) { }
    };



    let sendMessage = () => {
        console.log(socketRef.current);
        socketRef.current.emit('chat-message', message, username)
        // jaise user send message button mae click kiya to 3 chij bhejo event name, message, name of sender
        setMessage("");
        // input field empoty kar do

        // this.setState({ message: "", sender: username })
    }


    let connect = () => {
        setAskForUsername(false);
        getMedia();
        startSpeechRecognition();
        // It starts speech recognition in the participant's browser.
    }

    // Ask the AI assistant a question live, during the meeting.
    let askAi = async () => {
        const question = aiInput.trim();
        if (!question || aiLoading) return;

        setAiInput("");
        setAiError("");
        setAiLoading(true);

        const historyForRequest = aiMessages.map((m) => ({ role: m.role, text: m.text }));
        setAiMessages((prev) => [...prev, { role: "user", text: question }]);

        try {
            const response = await fetch(`${server_url}/api/v1/ai/ask`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ question, history: historyForRequest, transcript: transcriptMessages }),
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.message || "Failed to get an answer");
            }

            setAiMessages((prev) => [...prev, { role: "assistant", text: data.answer }]);
        } catch (e) {
            console.log(e);
            setAiError(e.message || "Something went wrong asking the AI assistant");
        } finally {
            setAiLoading(false);
        }
    }

    let handleAiInputKeyDown = (e) => {
        if (e.key === "Enter") {
            askAi();
        }
    }

    // Summarize what was actually said in the meeting (spoken words, turned
    // into text by everyone's browser via startSpeechRecognition), into a
    // summary, key points, and action items.
    let summarizeMeeting = async () => {
        if (summaryLoading) return;

        if (transcriptMessages.length === 0) {
            setAiError("Nothing has been said yet to summarize");
            return;
        }

        setAiError("");
        setSummaryLoading(true);

        try {
            const response = await fetch(`${server_url}/api/v1/ai/summarize`, {
                method: "POST",
                
                headers: { "Content-Type": "application/json" },
                // Request body mein transcript array send hota hai:
                body: JSON.stringify({ messages: transcriptMessages }),
            });

            // Ye backend ka JSON response read karta hai.
            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.message || "Failed to generate summary");
            }

            setSummaryText(data.summary);
        } catch (e) {
            console.log(e);
            setAiError(e.message || "Something went wrong generating the summary");
        } finally {
            setSummaryLoading(false);
        }
    }


    return (
        <div>

            {askForUsername === true ?

                <div>


                    <h2>Enter into Lobby </h2>
                    <TextField id="outlined-basic" label="Username" value={username} onChange={e => setUsername(e.target.value)} variant="outlined" />
                    <Button variant="contained" onClick={connect}>Connect</Button>


                    <div>
                        <video ref={localVideoref} autoPlay muted></video>
                    </div>

                </div> :


                <div className={styles.meetVideoContainer}>

                    {activeTab !== null ? <div className={styles.sidePanel}>

                        <div className={styles.tabRow}>
                            <button
                                className={`${styles.tabButton} ${activeTab === 'ai' ? styles.tabButtonActive : ''}`}
                                onClick={() => setActiveTab('ai')}
                            >
                                AI Assistant
                            </button>
                            <button
                                className={`${styles.tabButton} ${activeTab === 'chat' ? styles.tabButtonActive : ''}`}
                                onClick={() => { setActiveTab('chat'); setNewMessages(0); }}
                            >
                                Chat
                                {newMessages > 0 ? <span className={styles.tabBadge}>{newMessages}</span> : null}
                            </button>
                        </div>

                        <div className={styles.tabPanelBody}>

                            {activeTab === 'chat' ? (
                                <div className={styles.chatContainer}>

                                    <div className={styles.chattingDisplay}>

                                        {messages.length !== 0 ? messages.map((item, index) => {
                                            return (
                                                <div style={{ marginBottom: "20px" }} key={index}>
                                                    <p style={{ fontWeight: "bold" }}>{item.sender}</p>
                                                    <p>{item.data}</p>
                                                </div>
                                            )
                                        }) : <p>No Messages Yet</p>}

                                    </div>

                                    <div className={styles.chattingArea}>
                                        <TextField fullWidth value={message} onChange={(e) => setMessage(e.target.value)} id="outlined-basic" label="Enter Your chat" variant="outlined" size="small" />
                                        <Button variant='contained' onClick={sendMessage}>Send</Button>
                                    </div>

                                </div>
                            ) : null}

                            {activeTab === 'ai' ? (
                                <>
                                    <div className={styles.aiHeaderRow}>
                                        <Button
                                            variant="outlined"
                                            size="small"
                                            onClick={summarizeMeeting}
                                            disabled={summaryLoading}
                                        >
                                            {summaryLoading ? <CircularProgress size={18} /> : "Summarize meeting"}
                                        </Button>
                                    </div>

                                    {transcriptSupported ? (
                                        <p style={{ fontSize: "0.8rem", color: "gray" }}>🎙️ Listening — {transcriptMessages.length} line(s) captured</p>
                                    ) : (
                                        <p style={{ fontSize: "0.8rem", color: "red" }}>Live speech-to-text isn't supported in this browser. Try Chrome or Edge.</p>
                                    )}

                                    <div className={styles.aiMessagesDisplay}>

                                        {summaryText ? (
                                            <div className={styles.summaryBox}>
                                                <p style={{ fontWeight: "bold", marginTop: 0 }}>Meeting Summary</p>
                                                <p style={{ margin: 0 }}>{summaryText}</p>
                                            </div>
                                        ) : <></>}

                                        {aiError ? <p style={{ color: "red" }}>{aiError}</p> : <></>}

                                        {aiMessages.length === 0 && !summaryText ? (
                                            <p>Ask a question about the meeting, or anything else, and the AI will answer here without interrupting the call.</p>
                                        ) : <></>}

                                        {aiMessages.map((item, index) => (
                                            item.role === "user" ? (
                                                <div className={styles.aiBubbleUser} key={index}>
                                                    <p style={{ fontWeight: "bold", margin: 0 }}>You asked</p>
                                                    <p style={{ margin: 0 }}>{item.text}</p>
                                                </div>
                                            ) : (
                                                <div className={styles.aiBubbleAnswer} key={index}>
                                                    <p style={{ fontWeight: "bold", margin: 0 }}>AI</p>
                                                    <p style={{ margin: 0 }}>{item.text}</p>
                                                </div>
                                            )
                                        ))}

                                        {aiLoading ? <CircularProgress size={20} /> : <></>}

                                    </div>

                                    <div className={styles.aiInputRow}>
                                        <TextField
                                            fullWidth
                                            value={aiInput}
                                            onChange={(e) => setAiInput(e.target.value)}
                                            onKeyDown={handleAiInputKeyDown}
                                            id="ai-question-input"
                                            label="Ask the AI a question"
                                            variant="outlined"
                                            size="small"
                                        />
                                        <Button variant='contained' onClick={askAi} disabled={aiLoading}>Ask</Button>
                                    </div>
                                </>
                            ) : null}

                        </div>

                    </div> : <></>}


                    <div className={styles.buttonContainers}>
                        <IconButton onClick={handleVideo} style={{ color: "white" }}>
                            {(video === true) ? <VideocamIcon /> : <VideocamOffIcon />}
                        </IconButton>
                        <IconButton onClick={handleEndCall} style={{ color: "red" }}>
                            <CallEndIcon />
                        </IconButton>
                        <IconButton onClick={handleAudio} style={{ color: "white" }}>
                            {audio === true ? <MicIcon /> : <MicOffIcon />}
                        </IconButton>

                        {screenAvailable === true ?
                            <IconButton onClick={handleScreen} style={{ color: "white" }}>
                                {screen === true ? <ScreenShareIcon /> : <StopScreenShareIcon />}
                            </IconButton> : <></>}

                        <Badge badgeContent={newMessages} max={999} color='orange'>
                            <IconButton onClick={openChatTab} style={{ color: "white" }}>
                                <ChatIcon />                        </IconButton>
                        </Badge>

                        <IconButton onClick={openAiTab} style={{ color: "white" }}>
                            <SmartToyIcon />
                        </IconButton>

                    </div>


                    <video className={styles.meetUserVideo} ref={localVideoref} autoPlay muted></video>

                    <div className={styles.conferenceView}>
                        {videos.map((video) => (
                            <div key={video.socketId}>
                                <VideoTile video={video} />
                            </div>

                        ))}

                    </div>

                </div>

            }

        </div>
    )
}