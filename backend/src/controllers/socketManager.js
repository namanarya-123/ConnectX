import { Server } from "socket.io"


let connections = {}
let messages = {}
let transcripts = {}
let timeOnline = {}

export const connectToSocket = (server) => {
    const io = new Server(server, {
        cors: {
            origin: "*",
            methods: ["GET", "POST"],
            allowedHeaders: ["*"],
            credentials: true
        }
    });


    io.on("connection", (socket) => {

        console.log("SOMETHING CONNECTED")

        socket.on("join-call", (path) => {

            if (connections[path] === undefined) {
                connections[path] = []
            }
            connections[path].push(socket.id)

            timeOnline[socket.id] = new Date();

            // connections[path].forEach(elem => {
            //     io.to(elem)
            // })

            for (let a = 0; a < connections[path].length; a++) {
                io.to(connections[path][a]).emit("user-joined", socket.id, connections[path])
            }

            // do log phele se meeting mae hai aur koi dusra metting mae aa jata hai ki usko sara message ka bhej dega.
            // messages[path] !== undefined checks whether chat history already exists for that meeting.
            if (messages[path] !== undefined) {
                for (let a = 0; a < messages[path].length; ++a) {
                    io.to(socket.id).emit("chat-message", messages[path][a]['data'],
                        messages[path][a]['sender'], messages[path][a]['socket-id-sender'])
                }
            }

            if (transcripts[path] !== undefined) {
                for (let a = 0; a < transcripts[path].length; ++a) {
                    io.to(socket.id).emit("speech-transcript", transcripts[path][a]['data'],
                        transcripts[path][a]['sender'], transcripts[path][a]['socket-id-sender'])
                }
            }

        })

        socket.on("signal", (toId, message) => {
            io.to(toId).emit("signal", socket.id, message);
        })

        socket.on("chat-message", (data, sender) => {

            // Backend check karta hai ki current socket kis meeting room mein present hai.
            const [matchingRoom, found] = Object.entries(connections)
                .reduce(([room, isFound], [roomKey, roomValue]) => {


                    // jo message aaya to check kar raha hai ki user iss room mae present hai ki nahi, tab hi n second person ko message bhejega
                    if (!isFound && roomValue.includes(socket.id)) {
                        return [roomKey, true];
                    }
                    // taki ek meeting ka message dusre meeting mae n mile


                    return [room, isFound];

                }, ['', false]);

                // Message ko corresponding meeting room ke array mein store kiya jaata hai.
            if (found === true) {
                if (messages[matchingRoom] === undefined) {
                    messages[matchingRoom] = []
                }

                messages[matchingRoom].push({ 'sender': sender, "data": data, "socket-id-sender": socket.id })
                console.log("message", matchingRoom, ":", sender, data)
                // yahan tak bacckend messgae ko store kiya uske baad message ko broadcast karega

                // connections[matchingRoom] se room ke saare socket IDs milte hain.
                // forEach() har participant par iterate karta hai.
                // io.to(elem).emit() har participant ko message bhejta hai.
                connections[matchingRoom].forEach((elem) => {
                    io.to(elem).emit("chat-message", data, sender, socket.id)
                })
            }

        })

        // Spoken words, converted to text in each participant's own browser
        // via the Web Speech API, broadcast to the room so a full verbal
        // transcript can be built and summarized later.
        socket.on("speech-transcript", (data, sender) => {

            // It identifies which meeting the sender belongs to by checking the socket ID in connections.
            const [matchingRoom, found] = Object.entries(connections)
                .reduce(([room, isFound], [roomKey, roomValue]) => {

                    if (!isFound && roomValue.includes(socket.id)) {
                        return [roomKey, true];
                    }

                    return [room, isFound];

                }, ['', false]);

                

            if (found === true) {
                if (transcripts[matchingRoom] === undefined) {
                    transcripts[matchingRoom] = []
                }

                transcripts[matchingRoom].push({ 'sender': sender, "data": data, "socket-id-sender": socket.id })

                // Matlab meeting ke sabhi connected participants ko transcript event milta hai.
                connections[matchingRoom].forEach((elem) => {
                    io.to(elem).emit("speech-transcript", data, sender, socket.id)
                })
            }

        })

        socket.on("disconnect", () => {

            var diffTime = Math.abs(timeOnline[socket.id] - new Date())

            var key

            for (const [k, v] of JSON.parse(JSON.stringify(Object.entries(connections)))) {

                for (let a = 0; a < v.length; ++a) {
                    if (v[a] === socket.id) {
                        key = k

                        for (let a = 0; a < connections[key].length; ++a) {
                            io.to(connections[key][a]).emit('user-left', socket.id)
                        }

                        var index = connections[key].indexOf(socket.id)

                        connections[key].splice(index, 1)


                        if (connections[key].length === 0) {
                            delete connections[key]
                        }
                    }
                }

            }


        })


    })


    return io;
}