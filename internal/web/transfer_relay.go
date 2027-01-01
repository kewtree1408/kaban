package web

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/kewtree1408/kaban/internal/ticket"
)

// transferRelay moves a ticket between two servers that do not know about each
// other. The ticket arrives on this board first and leaves from it, so each leg
// keeps its own receipts and recovery. A failed second leg leaves the ticket
// here, Open.
type transferRelay struct {
	request TransferRequest
	in, out transferCoordinator
}

func newTransferRelay(local transferService, q TransferRequest, source, destination *PeerClient) transferRelay {
	in, out := q, q
	in.Destination, in.Settings = "primary", ticket.TransferSettings{}
	out.Source, out.InvocationID = "primary", ""
	in.Revision, in.Review, out.Revision, out.Review = "", "", "", ""
	if q.Operation != "" {
		out.Operation = relayOperation(q.Operation)
	}
	return transferRelay{q, transferCoordinator{local, source, in}, transferCoordinator{local, destination, out}}
}

// The browser keeps one operation ID. Derive the second one so a status check
// after a reload finds both legs.
func relayOperation(operation string) string {
	sum := sha256.Sum256([]byte("relay " + operation))
	sum[6], sum[8] = sum[6]&0x0f|0x40, sum[8]&0x3f|0x80
	return fmt.Sprintf("%x-%x-%x-%x-%x", sum[:4], sum[4:6], sum[6:8], sum[8:10], sum[10:16])
}

func (r transferRelay) checkAccess(ctx context.Context) error {
	return errors.Join(r.in.checkAccess(ctx), r.out.checkAccess(ctx))
}

func (r transferRelay) prepare(ctx context.Context) error { return r.in.prepare(ctx) }

func (r transferRelay) preview(ctx context.Context) (TransferReply, error) {
	reply, _, err := r.review(ctx)
	return reply, err
}

// review checks both legs without moving anything. It returns the destination's
// answer for the operator and this board's answer for the first leg.
func (r transferRelay) review(ctx context.Context) (reply, arrival TransferReply, err error) {
	if err := r.out.checkAccess(ctx); err != nil {
		return reply, arrival, err
	}
	in, out := r.in, r.out
	in.request.Operation, out.request.Operation = "", ""
	packet, err := in.snapshot(ctx)
	if err != nil {
		return reply, arrival, err
	}
	if arrival, err = in.previewPacket(ctx, packet); err != nil {
		return reply, arrival, fmt.Errorf("the ticket has to pass through this machine, which refused it: %w", err)
	}
	last, err := out.call(ctx, "primary", "previous", TransferPacket{Request: out.request})
	if err != nil {
		return reply, arrival, err
	}
	packet.Previous = last.Packet.Previous
	packet.Request = out.request
	packet.Request.Revision = arrival.Revision
	if reply, err = out.previewPacket(ctx, packet); err != nil {
		return reply, arrival, err
	}
	reply.Review, err = r.reviewKey(arrival.Revision, reply.Ticket)
	return reply, arrival, err
}

// The first leg rewrites the ticket, so its revision and the destination's own
// review change on the way. Compare what the operator saw instead.
func (r transferRelay) reviewKey(revision string, t *TicketInfo) (string, error) {
	data, err := json.Marshal([]any{revision, r.request.Settings, t.RunPreview, t.Blockers, t.ClaimWarnings,
		t.Pipeline, t.Agent, t.Path, t.Branch, t.BaseBranch})
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("%x", sha256.Sum256(data)), nil
}

func (r transferRelay) move(ctx context.Context, confirm bool) (TransferReply, error) {
	if confirm {
		arrival, err := r.in.status(ctx, "primary")
		if err != nil {
			return TransferReply{}, err
		}
		if arrival.Reply.State == "unknown" {
			return r.start(ctx)
		}
	}
	landed, err := r.in.move(ctx, false)
	if err != nil || landed.State != "completed" {
		return landed, err
	}
	reply, err := r.out.move(ctx, false)
	if err != nil {
		return r.stopped(err), nil
	}
	return reply, nil
}

func (r transferRelay) start(ctx context.Context) (TransferReply, error) {
	reply, arrival, err := r.review(ctx)
	if err != nil {
		return TransferReply{}, err
	}
	if reply.Revision != r.request.Revision || reply.Review != r.request.Review {
		return TransferReply{}, errors.New("ticket or destination settings changed, review the transfer again")
	}
	// Finish both legs even if the operator closes the browser.
	ctx = context.WithoutCancel(ctx)
	in := r.in
	in.request.Revision, in.request.Review = arrival.Revision, arrival.Review
	landed, err := in.move(ctx, true)
	if err != nil || landed.State != "completed" {
		return landed, err
	}
	moved, err := r.send(ctx)
	if err != nil {
		return r.stopped(err), nil
	}
	return moved, nil
}

func (r transferRelay) send(ctx context.Context) (TransferReply, error) {
	out := r.out
	out.request.Operation = ""
	next, err := out.preview(ctx)
	if err != nil {
		return TransferReply{}, err
	}
	key, err := r.reviewKey(r.request.Revision, next.Ticket)
	if err != nil {
		return TransferReply{}, err
	}
	if key != r.request.Review {
		return TransferReply{}, errors.New("the destination settings changed")
	}
	out.request.Operation, out.request.Revision, out.request.Review = r.out.request.Operation, next.Revision, next.Review
	return out.move(ctx, true)
}

func (r transferRelay) stopped(err error) TransferReply {
	return TransferReply{State: "stopped", Error: fmt.Sprintf("The ticket is on this machine now and stays Open. It did not reach %s: %v", r.out.peer.name, err)}
}
