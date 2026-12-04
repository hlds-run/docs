// Reviewed against the pinned AMX Mod X fakemeta/forward.cpp wrappers and
// Valve HLSDK engine/eiface.h. Publish Pawn argument shapes from the forward
// registration, not from the related engfunc/dllfunc call selectors.
const docs = new Map(`
PrecacheModel|Adds a model to the map's precache table.|path|Model precache index.
PrecacheSound|Adds a sound sample to the map's precache table.|sample|Sound precache index.
SetModel|Assigns a model to an entity.|entity model
ModelIndex|Looks up an already precached model by name.|model|Model index.
ModelFrames|Looks up the frame count for a precached model index.|modelIndex|Frame count.
SetSize|Sets the entity's local bounding-box extents.|entity mins maxs
ChangeLevel|Requests a map transition, optionally through a landmark.|map landmark
VecToYaw|Converts a direction vector into a yaw angle.|direction|Yaw in degrees.
VecToAngles|Converts a direction vector into pitch, yaw and roll.|direction angles
MoveToOrigin|Attempts to move an entity toward a goal with the specified movement mode.|entity goal distance moveType
ChangeYaw|Turns an entity toward its ideal yaw.|entity
ChangePitch|Turns an entity toward its ideal pitch.|entity
FindEntityByString|Searches after an entity for a matching string field, such as a classname or targetname.|startAfter field value|Matching entity, if any.
GetEntityIllum|Queries the light level of an entity.|entity|Integer light level.
FindEntityInSphere|Continues an entity search within a sphere.|startAfter center radius|Matching entity, if any.
FindClientInPVS|Selects a client in the entity's potentially visible set.|entity|Client entity, if any.
EntitiesInPVS|Builds a chain of entities in the potentially visible set.|entity|Head of the entity chain.
MakeVectors|Computes the global forward, right and up vectors from an angle vector.|angles
AngleVectors|Computes forward, right and up vectors from the supplied angles.|angles forwardVector rightVector upVector
CreateEntity|Allocates an entity slot without a classname argument.||New entity, if allocation succeeds.
RemoveEntity|Removes an entity from the engine.|entity
CreateNamedEntity|Creates an entity by classname. The argument is an engine string-table index, not a Pawn string.|classNameStringIndex|New entity, if creation succeeds.
MakeStatic|Converts an entity into a static entity.|entity
EntIsOnFloor|Tests whether an entity is supported from below.|entity|Integer floor-test result.
DropToFloor|Tries to place an entity on the floor beneath its current origin.|entity|Integer drop result.
WalkMove|Attempts a horizontal move at the given yaw and distance using an engine movement mode.|entity yaw distance mode|Integer movement result.
SetOrigin|Moves an entity to a world-space position and updates its spatial linkage.|entity origin
EmitSound|Plays a sound sample from an entity channel.|entity channel sample volume attenuation flags pitch
EmitAmbientSound|Plays a sound at a specified world-space origin.|entity origin sample volume attenuation flags pitch
TraceLine|Traces a line between two world-space points. The result handle is available to the hook; inspect the filled trace in a post hook.|start end noMonsters entityToSkip traceHandle
TraceToss|Traces the projected toss of an entity, with an optional entity to ignore.|entity entityToIgnore traceHandle
TraceMonsterHull|Traces using the supplied entity's hull between two points.|entity start end noMonsters entityToSkip traceHandle|Integer trace result; detailed collision data is in the trace handle.
TraceHull|Sweeps a predefined collision hull instead of an infinitesimal line.|start end noMonsters hullNumber entityToSkip traceHandle
TraceModel|Traces a hull against a specific model entity.|start end hullNumber entity traceHandle
TraceTexture|Looks up the texture hit along a line on the supplied entity.|textureEntity start end|Texture name, if found.
TraceSphere|Traces a sphere between two points. This AMX Mod X build registers five Pawn arguments even though the C hook also supplies a trace-result pointer; do not assume a sixth Pawn argument is available.|start end noMonsters radius entityToSkip
GetAimVector|Asks the engine to compute an aiming direction for the entity.|entity speed direction
ParticleEffect|Emits a particle effect at a point in the supplied direction.|origin direction color count
LightStyle|Updates the animation pattern of a numbered light style.|style pattern
DecalIndex|Looks up an engine decal by name.|name|Decal index.
PointContents|Classifies a world-space point, for example as empty, solid or water.|point|Engine contents code.
MessageBegin|Opens an outgoing engine message. Destination determines whether the origin or player is relevant.|destination messageType origin recipient
MessageEnd|Closes the current outgoing engine message. No payload is passed to the hook.
WriteByte|Writes a byte-sized unsigned field into the open message.|value
WriteChar|Writes a byte-sized signed field into the open message.|value
WriteShort|Writes a 16-bit integer field into the open message.|value
WriteLong|Writes a 32-bit integer field into the open message.|value
WriteAngle|Writes an angle using the engine's network encoding.|angle
WriteCoord|Writes a coordinate using the engine's network encoding.|coordinate
WriteString|Writes a NUL-terminated string into the open message.|value
WriteEntity|Writes an entity index into the open message.|entity
CVarGetFloat|Reads a named console variable as a number.|name|Numeric value.
CVarGetString|Reads a named console variable as text.|name|String value.
CVarSetFloat|Assigns a numeric value to a named console variable.|name value
CVarSetString|Assigns a string value to a named console variable.|name value
FreeEntPrivateData|Hooks the engine request to free Game DLL data associated with an entity. The pinned module registers an array but dispatches an entity index; no reliable Pawn signature is shown.|!
SzFromIndex|Resolves an engine string-table index. The pinned module registers a string but dispatches a numeric index; no reliable Pawn signature is shown.|!|String-table entry.
AllocString|Places text in the engine string table.|value|Engine string-table index.
RegUserMsg|Registers a named user message with a fixed size or the variable-size marker.|name size|User message ID.
AnimationAutomove|Applies animation-driven entity movement for a time interval.|entity time
GetBonePosition|Queries a model bone's origin and angles. The engine fills the vectors during the call.|entity bone origin angles
GetAttachment|Queries a model attachment's origin and angles. The engine fills the vectors during the call.|entity attachment origin angles
SetView|Switches the entity through which a client views the world.|client viewEntity
Time|Queries the engine's time source; this is not a frame notification.||Engine time as a float.
CrosshairAngle|Sets the pitch and yaw offsets of a client's crosshair.|client pitch yaw
FadeClientVolume|Requests a client volume fade with separate fade-out, hold and fade-in intervals.|client fadePercent fadeOutSeconds holdSeconds fadeInSeconds
SetClientMaxspeed|Sets a client entity's maximum movement speed.|client maxSpeed
CreateFakeClient|Allocates a fake client with the supplied name.|name|Fake client entity, if creation succeeds.
RunPlayerMove|Feeds a synthetic movement command to a fake client, including movement axes, buttons, impulse and command duration.|fakeClient viewAngles forwardMove sideMove upMove buttons impulse milliseconds
NumberOfEntities|Queries the engine's entity count.||Entity count.
StaticDecal|Places a static decal at a world position on the specified entity/model.|origin decalIndex entityIndex modelIndex
PrecacheGeneric|Adds a generic resource without treating it as a model or sound.|path|Generic resource index.
BuildSoundMsg|Asks the engine to build a sound message with explicit destination, message type and recipient.|entity channel sample volume attenuation flags pitch destination messageType origin recipient
GetPhysicsKeyValue|Looks up a key from the player's physics info string, rather than ordinary user info.|client key|Physics key value.
SetPhysicsKeyValue|Writes a key into the player's physics info string.|client key value
GetPhysicsInfoString|Reads the player's full physics info string rather than one key.|client|Physics info string.
PrecacheEvent|Precaches a playback-event script.|eventType path|Event index.
PlaybackEvent|Plays a precached event. The meanings of the two float, integer and boolean event arguments depend on the event script.|flags invoker eventIndex delay origin angles floatParam1 floatParam2 intParam1 intParam2 boolParam1 boolParam2
CheckVisibility|Tests an entity against an engine-supplied visibility set. The set is an opaque pointer represented by a cell, not a Pawn array.|entity visibilitySet|Integer visibility result.
GetCurrentPlayer|Queries the player currently associated with engine processing.||Engine player value.
CanSkipPlayer|Asks whether engine processing may skip the given player.|client|Integer skip result.
SetGroupMask|Sets the engine group mask and the operation used to compare it.|mask operation
Voice_GetClientListening|Queries voice routing for an ordered receiver/sender pair.|receiver sender|Whether the receiver hears the sender.
Voice_SetClientListening|Changes voice routing for an ordered receiver/sender pair.|receiver sender listen|Boolean engine result.
InfoKeyValue|Reads a key from an info buffer passed as a string to Pawn.|infoBuffer key|Value associated with the key.
SetKeyValue|Writes a key/value pair to an engine info buffer; Fakemeta forwards the buffer as a string.|infoBuffer key value
SetClientKeyValue|Writes a key/value pair to the specified client's info buffer.|client infoBuffer key value
GetPlayerAuthId|Queries a player's authentication identifier through the engine.|client|Authentication ID string.
GetPlayerWONId|Queries the legacy WON identifier, not the Steam authentication string.|client|Unsigned WON ID as an engine integer.
IsMapValid|Asks the engine whether a named map is valid.|map|Integer validity result.
Spawn|Dispatches the Game DLL's spawn routine for an entity; this is not limited to players.|entity|Game DLL spawn status.
Think|Dispatches the scheduled Game DLL think callback for an entity.|entity
Use|Dispatches an entity-use interaction to the used entity, with the other entity as the second argument.|entity other
Touch|Dispatches a touch interaction to the first entity when it contacts the other.|entity other
Blocked|Notifies an entity that its movement was blocked by another entity.|entity blocker
KeyValue|Passes a map key/value record to an entity. The second argument is a KeyValueData handle for get_kvd/set_kvd, not the key string itself.|entity keyValueHandle
SetAbsBox|Recomputes an entity's absolute collision bounds.|entity
ClientConnect|Asks the Game DLL to accept or reject a connecting client. The fourth parameter is the rejection-reason buffer; it is not the eventual disconnect reason.|client name address rejectReason|Whether the Game DLL accepts the connection.
ClientDisconnect|Notifies the Game DLL that the client is leaving its slot.|client
ClientKill|Dispatches a client's suicide request, not notification of every player death.|client
ClientPutInServer|Notifies the Game DLL that a newly connected client is entering the server.|client
ClientCommand|Dispatches a command from a client. Only the client index is passed; read command arguments separately.|client
ServerDeactivate|Notifies the Game DLL that the current server/map is deactivating.
PlayerPreThink|Runs the Game DLL's per-player processing before movement.|client
PlayerPostThink|Runs the Game DLL's per-player processing after movement.|client
StartFrame|Calls the Game DLL at the start of a server frame. There is no player argument.
ParmsNewLevel|Lets the Game DLL prepare parameters for a new level.
ParmsChangeLevel|Lets the Game DLL prepare parameters for a level transition.
GetGameDescription|Asks the Game DLL for the game description displayed in server listings. Server-info queries can trigger it; it has no client or other Pawn argument. In a post hook, use get_orig_retval to read the original string.||Game description string.
SpectatorConnect|Notifies the Game DLL that a spectator entity has connected.|spectator
SpectatorDisconnect|Notifies the Game DLL that a spectator entity is disconnecting.|spectator
SpectatorThink|Dispatches Game DLL processing for a spectator entity.|spectator
Sys_Error|Notifies the Game DLL of an engine system error. It is not a recovery callback.|errorText
PM_FindTextureType|Classifies a surface texture for player movement, such as selecting a footstep material.|texture|Single material code returned by the Game DLL.
RegisterEncoders|Lets the Game DLL register delta encoders for networked state.
CreateInstBaselines|Lets the Game DLL register baselines for entity types that need them, including those not placed on the map. This selector has no Pawn arguments.
AllowLagCompensation|Asks whether the Game DLL allows engine lag compensation.||Integer permission result.
AlertMessage|Hooks an engine diagnostic or log alert. Pawn receives the formatted text rather than the C format string and variadic arguments.|alertType message
OnFreeEntPrivateData|Notifies the Game DLL before the engine frees an entity's private data; distinct from the engine free request.|entity
GameShutdown|Notifies the Game DLL of game shutdown; separate from current-map deactivation.
ShouldCollide|Asks the Game DLL whether two entities should collide.|entity other|Integer collision decision.
ClientUserInfoChanged|Notifies the Game DLL of a change to the client's user info. The second argument is the underlying info-buffer pointer in a cell, not a Pawn string.|client infoBufferHandle
UpdateClientData|Populates the client's network state. The third argument is a clientdata handle for get_cd/set_cd; the second controls whether to send weapon data.|client sendWeapons clientDataHandle
AddToFullPack|Decides whether to include a candidate entity in a recipient's network snapshot. The state and visibility set are handles, not Pawn arrays. This can run for many entities and recipients in one server frame.|entityStateHandle entityNumber entity recipient hostFlags isPlayer visibilitySet|Nonzero includes the entity in the snapshot; zero omits it.
CmdStart|Starts processing an incoming user command. The command handle is used with get_uc/set_uc; the random seed is a separate argument.|client userCommandHandle randomSeed
CmdEnd|Finishes processing a client's user command.|client
CreateInstBaseline|Registers one instanced baseline in the engine. Unlike CreateInstBaselines, it receives the classname's engine string index and an entity-state handle.|classNameStringIndex baselineHandle|Engine baseline index.
CreateBaseline|Builds the default network state for a particular entity for delta compression.|isPlayer entityIndex baselineHandle entity playerModelIndex playerMins playerMaxs
GetInfoKeyBuffer|Obtains the engine info buffer for an entity.|entity|Underlying engine info buffer.
ClientPrintf|Prints to a client using an engine print type such as the console or center display.|client printType message
ServerPrint|Writes text to the server console.|message
`.trim().split('\n').map((line) => {
  const [name, description, args = '', returns = null] = line.split('|');
  return ['FM_' + name, { description, args: args === '!' ? null : args.split(' ').filter(Boolean), returns }];
}));

// The public include uses the abbreviated selector names; the dispatch
// enum in forward.h uses "Instanced". Both aliases share the same ordinal.
const publicName = {
  FM_CreateInstancedBaselines: 'FM_CreateInstBaselines',
  FM_CreateInstancedBaseline: 'FM_CreateInstBaseline',
};

const pawnArgument = {
  FP_CELL: (name) => name,
  FP_CELL_BYREF: (name) => '&' + name,
  FP_FLOAT: (name) => 'Float:' + name,
  FP_FLOAT_BYREF: (name) => '&Float:' + name,
  FP_STRING: (name) => name + '[]',
  FP_STRINGEX: (name) => name + '[]',
  // All documented FP_ARRAY registrations in this source are 3-cell
  // vectors prepared by PREPARE_VECTOR or the vector wrapper macros.
  FP_ARRAY: (name) => 'Float:' + name + '[3]',
};

export function parseFakemetaForwardDocs(source) {
  const members = new Map();
  const lines = source.split(/\r?\n/);
  let name;
  for (const [index, line] of lines.entries()) {
    const member = /^\s*case\s+(FM_\w+)\s*:/.exec(line)?.[1];
    if (member) name = publicName[member] ?? member;
    if (/^\s*(?:break;|default:)/.test(line)) name = undefined;
    const match = /^\s*fId\s*=\s*MF_RegisterSPForwardByName\(amx,\s*funcname,\s*(.*?)FP_DONE\);/.exec(line);
    if (!name || !match) continue;
    const doc = docs.get(name);
    if (!doc) continue;
    const types = match[1].split(',').map((type) => type.trim()).filter(Boolean);
    const parameters = doc.args?.length === types.length && types.every((type) => pawnArgument[type])
      ? types.map((type, i) => pawnArgument[type](doc.args[i])) : null;
    members.set(name, { description: doc.description, parameters, returns: doc.returns, sourceLine: index + 1 });
  }
  return members;
}
