export interface CompareOperationTicket {
    readonly id: number;
    readonly revision: number;
}

export interface CompareOperationCoordinator {
    begin(): CompareOperationTicket;
    owns(ticket: CompareOperationTicket): boolean;
    finish(ticket: CompareOperationTicket): boolean;
    invalidate(): boolean;
    dispose(): void;
}

interface CompareOperationCoordinatorOptions {
    onBusyChange?(busy: boolean): void;
}

/**
 * Owns the visible request bracket independently from transport cancellation.
 * A backend may ignore AbortSignal and settle later; ticket ownership keeps
 * that stale completion from publishing or clearing a newer operation's UI.
 */
export function createCompareOperationCoordinator({
    onBusyChange = () => {},
}: CompareOperationCoordinatorOptions = {}): CompareOperationCoordinator {
    let sequence = 0;
    let revision = 0;
    let active: CompareOperationTicket | null = null;
    let disposed = false;

    function settle(): boolean {
        if (!active) {
            return false;
        }
        active = null;
        onBusyChange(false);
        return true;
    }

    function owns(ticket: CompareOperationTicket): boolean {
        return !disposed && ticket.revision === revision && active?.id === ticket.id;
    }

    return {
        begin(): CompareOperationTicket {
            const ticket = { id: ++sequence, revision };
            if (!disposed) {
                active = ticket;
                onBusyChange(true);
            }
            return ticket;
        },
        owns,
        finish(ticket): boolean {
            return owns(ticket) ? settle() : false;
        },
        invalidate(): boolean {
            revision += 1;
            return settle();
        },
        dispose(): void {
            if (disposed) {
                return;
            }
            disposed = true;
            revision += 1;
            settle();
        },
    };
}
